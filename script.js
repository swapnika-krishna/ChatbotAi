/* ==========================================================================
   ChatPilot — Vanilla JavaScript Frontend
   Communicates with the Express backend (/api/chat) backed by Gemini API.
   ========================================================================== */

(function () {
  "use strict";

  // DOM References
  const themeToggleBtn = document.getElementById("theme-toggle");
  const assistantBtn = document.getElementById("assistant-btn");
  const chatArea = document.getElementById("chat-area");
  const welcomeState = document.getElementById("welcome-state");
  const messagesEl = document.getElementById("messages");
  const chatForm = document.getElementById("chat-form");
  const messageInput = document.getElementById("message-input");
  const sendBtn = document.getElementById("send-btn");

  // In-memory conversation state for the active session only (no chat history storage)
  let conversation = [];
  let isGenerating = false;
  let activeController = null;
  let userScrolledUp = false;

  const SVG_NS = "http://www.w3.org/2000/svg";

  /* ------------------------------------------------------------------------
     Theme Handling (Light / Dark Mode)
     ------------------------------------------------------------------------ */

  function getCurrentTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark"
      ? "dark"
      : "light";
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const nextLabel =
      theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
    themeToggleBtn.setAttribute("aria-label", nextLabel);
    themeToggleBtn.setAttribute("title", nextLabel);
    try {
      localStorage.setItem("chatbot-theme", theme);
    } catch (_err) {
      // Ignore storage errors in restricted browsing modes
    }
  }

  applyTheme(getCurrentTheme());

  themeToggleBtn.addEventListener("click", () => {
    const nextTheme = getCurrentTheme() === "dark" ? "light" : "dark";
    applyTheme(nextTheme);
  });

  /* ------------------------------------------------------------------------
     Scroll Behavior
     ------------------------------------------------------------------------ */

  chatArea.addEventListener("scroll", () => {
    const distanceFromBottom =
      chatArea.scrollHeight - chatArea.scrollTop - chatArea.clientHeight;
    userScrolledUp = distanceFromBottom > 120;
  });

  function scrollToBottom(force) {
    if (force || !userScrolledUp) {
      chatArea.scrollTop = chatArea.scrollHeight;
    }
  }

  /* ------------------------------------------------------------------------
     Auto-Resizing Textarea & Button State
     ------------------------------------------------------------------------ */

  function resizeInput() {
    messageInput.style.height = "auto";
    const nextHeight = Math.min(messageInput.scrollHeight, 180);
    messageInput.style.height = nextHeight + "px";
  }

  function updateSendButtonState() {
    if (isGenerating) {
      sendBtn.disabled = false;
      sendBtn.classList.add("is-streaming");
      sendBtn.setAttribute("aria-label", "Stop generating");
      sendBtn.setAttribute("title", "Stop generating");
    } else {
      const hasText = messageInput.value.trim().length > 0;
      sendBtn.disabled = !hasText;
      sendBtn.classList.remove("is-streaming");
      sendBtn.setAttribute("aria-label", "Send message");
      sendBtn.setAttribute("title", "Send message");
    }
  }

  messageInput.addEventListener("input", () => {
    resizeInput();
    updateSendButtonState();
  });

  // Enter sends the message; Shift + Enter adds a newline
  messageInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!isGenerating && messageInput.value.trim().length > 0) {
        submitMessage();
      }
    }
  });

  chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (isGenerating) {
      stopGeneration();
      return;
    }
    if (messageInput.value.trim().length > 0) {
      submitMessage();
    }
  });

  /* ------------------------------------------------------------------------
     Top-Right Assistant / New Chat Icon
     ------------------------------------------------------------------------ */

  assistantBtn.addEventListener("click", () => {
    if (isGenerating) {
      stopGeneration();
    }
    conversation = [];
    messagesEl.textContent = "";
    welcomeState.classList.remove("hidden");
    userScrolledUp = false;
    messageInput.value = "";
    resizeInput();
    updateSendButtonState();
    messageInput.focus();
  });

  /* ------------------------------------------------------------------------
     Safe Icon Builders (inline SVG created via DOM APIs)
     ------------------------------------------------------------------------ */

  function createAssistantAvatar() {
    const avatar = document.createElement("div");
    avatar.className = "assistant-avatar";
    avatar.setAttribute("aria-hidden", "true");

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");

    const bubble = document.createElementNS(SVG_NS, "path");
    bubble.setAttribute("d", "M7.9 20A9 9 0 1 0 4 16.1L2 22Z");
    const eyeL = document.createElementNS(SVG_NS, "circle");
    eyeL.setAttribute("cx", "9.5");
    eyeL.setAttribute("cy", "11.5");
    eyeL.setAttribute("r", "0.9");
    eyeL.setAttribute("fill", "currentColor");
    eyeL.setAttribute("stroke", "none");
    const eyeR = document.createElementNS(SVG_NS, "circle");
    eyeR.setAttribute("cx", "14.5");
    eyeR.setAttribute("cy", "11.5");
    eyeR.setAttribute("r", "0.9");
    eyeR.setAttribute("fill", "currentColor");
    eyeR.setAttribute("stroke", "none");

    svg.appendChild(bubble);
    svg.appendChild(eyeL);
    svg.appendChild(eyeR);
    avatar.appendChild(svg);
    return avatar;
  }

  function createAlertIcon() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "error-icon");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("cx", "12");
    circle.setAttribute("cy", "12");
    circle.setAttribute("r", "10");
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", "12");
    line.setAttribute("y1", "8");
    line.setAttribute("x2", "12");
    line.setAttribute("y2", "12");
    const dot = document.createElementNS(SVG_NS, "line");
    dot.setAttribute("x1", "12");
    dot.setAttribute("y1", "16");
    dot.setAttribute("x2", "12.01");
    dot.setAttribute("y2", "16");

    svg.appendChild(circle);
    svg.appendChild(line);
    svg.appendChild(dot);
    return svg;
  }

  /* ------------------------------------------------------------------------
     Safe Markdown-to-DOM Renderer (no innerHTML injection)
     Supports: headings, paragraphs, bold, italic, inline code,
     fenced code blocks with Copy button, lists, blockquotes, tables, links, hr
     ------------------------------------------------------------------------ */

  function sanitizeUrl(rawUrl) {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.href;
      }
      return null;
    } catch (_err) {
      return null;
    }
  }

  function appendInlineMarkdown(container, text) {
    // Matches: inline code, markdown link, bold+italic, bold, italic
    const pattern =
      /(`[^`\n]+`)|(\[([^\]\n]+)\]\(([^)\s]+)\))|(\*\*\*([^*]+)\*\*\*)|(\*\*([^*]+)\*\*)|(__([^_]+)__)|(\*([^*\n]+)\*)|(_([^_\n]+)_)/g;

    let lastIndex = 0;
    let match;

    while ((match = pattern.exec(text)) !== null) {
      if (match.index > lastIndex) {
        container.appendChild(
          document.createTextNode(text.slice(lastIndex, match.index))
        );
      }

      if (match[1]) {
        const code = document.createElement("code");
        code.textContent = match[1].slice(1, -1);
        container.appendChild(code);
      } else if (match[2]) {
        const label = match[3];
        const safeHref = sanitizeUrl(match[4]);
        if (safeHref) {
          const anchor = document.createElement("a");
          anchor.href = safeHref;
          anchor.target = "_blank";
          anchor.rel = "noopener noreferrer";
          anchor.textContent = label;
          container.appendChild(anchor);
        } else {
          container.appendChild(document.createTextNode(match[2]));
        }
      } else if (match[5]) {
        const strong = document.createElement("strong");
        const em = document.createElement("em");
        appendInlineMarkdown(em, match[6]);
        strong.appendChild(em);
        container.appendChild(strong);
      } else if (match[7] || match[9]) {
        const strong = document.createElement("strong");
        appendInlineMarkdown(strong, match[8] || match[10]);
        container.appendChild(strong);
      } else if (match[11] || match[13]) {
        const em = document.createElement("em");
        appendInlineMarkdown(em, match[12] || match[14]);
        container.appendChild(em);
      }

      lastIndex = pattern.lastIndex;
    }

    if (lastIndex < text.length) {
      container.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
  }

  function createCodeBlock(language, codeText) {
    const wrapper = document.createElement("div");
    wrapper.className = "code-block";

    const header = document.createElement("div");
    header.className = "code-header";

    const langEl = document.createElement("span");
    langEl.className = "code-lang";
    langEl.textContent = language || "code";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "copy-btn";
    copyBtn.textContent = "Copy";
    copyBtn.setAttribute("aria-label", "Copy code to clipboard");

    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(codeText);
        copyBtn.textContent = "Copied";
        setTimeout(() => {
          copyBtn.textContent = "Copy";
        }, 1600);
      } catch (_err) {
        // Fallback copy using a temporary textarea
        const temp = document.createElement("textarea");
        temp.value = codeText;
        temp.style.position = "fixed";
        temp.style.opacity = "0";
        document.body.appendChild(temp);
        temp.select();
        try {
          document.execCommand("copy");
          copyBtn.textContent = "Copied";
        } catch (_copyErr) {
          copyBtn.textContent = "Failed";
        }
        document.body.removeChild(temp);
        setTimeout(() => {
          copyBtn.textContent = "Copy";
        }, 1600);
      }
    });

    header.appendChild(langEl);
    header.appendChild(copyBtn);

    const pre = document.createElement("pre");
    const code = document.createElement("code");
    code.textContent = codeText;
    pre.appendChild(code);

    wrapper.appendChild(header);
    wrapper.appendChild(pre);
    return wrapper;
  }

  function parseTableRow(line) {
    return line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());
  }

  function isTableDivider(line) {
    return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(line.trim());
  }

  function renderMarkdown(targetEl, markdown) {
    const fragment = document.createDocumentFragment();
    const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Skip blank lines
      if (!line.trim()) {
        i++;
        continue;
      }

      // Fenced code block (```lang ... ```)
      const fenceMatch = line.match(/^```([\w.+#-]*)\s*$/);
      if (fenceMatch) {
        const language = fenceMatch[1].trim();
        const codeLines = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++; // skip closing fence if present
        fragment.appendChild(createCodeBlock(language, codeLines.join("\n")));
        continue;
      }

      // Horizontal rule
      if (/^(\*{3,}|-{3,}|_{3,})\s*$/.test(line.trim())) {
        fragment.appendChild(document.createElement("hr"));
        i++;
        continue;
      }

      // Heading (# through ####)
      const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const heading = document.createElement("h" + level);
        appendInlineMarkdown(heading, headingMatch[2].trim());
        fragment.appendChild(heading);
        i++;
        continue;
      }

      // Markdown table
      if (
        line.includes("|") &&
        i + 1 < lines.length &&
        isTableDivider(lines[i + 1])
      ) {
        const tableWrap = document.createElement("div");
        tableWrap.className = "table-wrap";
        const table = document.createElement("table");

        const thead = document.createElement("thead");
        const headerRow = document.createElement("tr");
        for (const cellText of parseTableRow(line)) {
          const th = document.createElement("th");
          appendInlineMarkdown(th, cellText);
          headerRow.appendChild(th);
        }
        thead.appendChild(headerRow);
        table.appendChild(thead);

        i += 2; // skip header & separator
        const tbody = document.createElement("tbody");
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
          const tr = document.createElement("tr");
          for (const cellText of parseTableRow(lines[i])) {
            const td = document.createElement("td");
            appendInlineMarkdown(td, cellText);
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
          i++;
        }
        table.appendChild(tbody);
        tableWrap.appendChild(table);
        fragment.appendChild(tableWrap);
        continue;
      }

      // Blockquote
      if (/^>\s?/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^>\s?/, ""));
          i++;
        }
        const blockquote = document.createElement("blockquote");
        appendInlineMarkdown(blockquote, quoteLines.join(" "));
        fragment.appendChild(blockquote);
        continue;
      }

      // Unordered list (supports indented sub-items)
      if (/^\s*[-*+]\s+/.test(line)) {
        const ul = document.createElement("ul");
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          const itemMatch = lines[i].match(/^(\s*)[-*+]\s+(.*)$/);
          const li = document.createElement("li");
          const indentSpaces = itemMatch ? itemMatch[1].replace(/\t/g, "  ").length : 0;
          if (indentSpaces >= 2) {
            li.className = "list-nested";
          }
          appendInlineMarkdown(li, itemMatch ? itemMatch[2] : lines[i]);
          ul.appendChild(li);
          i++;
        }
        fragment.appendChild(ul);
        continue;
      }

      // Ordered list (supports indented sub-items)
      if (/^\s*\d+\.\s+/.test(line)) {
        const ol = document.createElement("ol");
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          const itemMatch = lines[i].match(/^(\s*)\d+\.\s+(.*)$/);
          const li = document.createElement("li");
          const indentSpaces = itemMatch ? itemMatch[1].replace(/\t/g, "  ").length : 0;
          if (indentSpaces >= 2) {
            li.className = "list-nested";
          }
          appendInlineMarkdown(li, itemMatch ? itemMatch[2] : lines[i]);
          ol.appendChild(li);
          i++;
        }
        fragment.appendChild(ol);
        continue;
      }

      // Paragraph (joins consecutive non-block lines)
      const paragraphLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^```/.test(lines[i]) &&
        !/^(#{1,4})\s+/.test(lines[i]) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i]) &&
        !/^>\s?/.test(lines[i]) &&
        !/^(\*{3,}|-{3,}|_{3,})\s*$/.test(lines[i].trim()) &&
        !(lines[i].includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1]))
      ) {
        paragraphLines.push(lines[i]);
        i++;
      }

      const p = document.createElement("p");
      paragraphLines.forEach((pLine, idx) => {
        if (idx > 0) p.appendChild(document.createElement("br"));
        appendInlineMarkdown(p, pLine);
      });
      fragment.appendChild(p);
    }

    targetEl.textContent = "";
    targetEl.appendChild(fragment);
  }

  /* ------------------------------------------------------------------------
     Action Icons & Clipboard Helpers
     ------------------------------------------------------------------------ */

  function createCopyIcon() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", "9");
    rect.setAttribute("y", "9");
    rect.setAttribute("width", "13");
    rect.setAttribute("height", "13");
    rect.setAttribute("rx", "2");
    rect.setAttribute("ry", "2");

    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1");

    svg.appendChild(rect);
    svg.appendChild(path);
    return svg;
  }

  function createCheckIcon() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.1");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const path = document.createElementNS(SVG_NS, "polyline");
    path.setAttribute("points", "20 6 9 17 4 12");

    svg.appendChild(path);
    return svg;
  }

  function createEditIcon() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.8");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const path1 = document.createElementNS(SVG_NS, "path");
    path1.setAttribute("d", "M12 20h9");
    const path2 = document.createElementNS(SVG_NS, "path");
    path2.setAttribute(
      "d",
      "M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"
    );

    svg.appendChild(path1);
    svg.appendChild(path2);
    return svg;
  }

  async function copyContentToClipboard(plainText, htmlText) {
    // Prefer ClipboardItem when formatted HTML is available so Docs/Word/Notion keep formatting
    if (
      htmlText &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === "function" &&
      typeof window.ClipboardItem === "function"
    ) {
      try {
        const item = new window.ClipboardItem({
          "text/plain": new Blob([plainText], { type: "text/plain" }),
          "text/html": new Blob([htmlText], { type: "text/html" }),
        });
        await navigator.clipboard.write([item]);
        return true;
      } catch (_err) {
        // Fall through to plain-text copy
      }
    }

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(plainText);
        return true;
      } catch (_err) {
        // Fall through to legacy textarea copy
      }
    }

    const temp = document.createElement("textarea");
    temp.value = plainText;
    temp.setAttribute("readonly", "");
    temp.style.position = "fixed";
    temp.style.opacity = "0";
    temp.style.pointerEvents = "none";
    document.body.appendChild(temp);
    temp.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (_execErr) {
      ok = false;
    }
    document.body.removeChild(temp);
    return ok;
  }

  function buildCleanHtmlForCopy(bubbleEl) {
    const clone = bubbleEl.cloneNode(true);
    // Remove interactive "Copy" buttons inside code blocks before exporting HTML
    clone.querySelectorAll(".copy-btn").forEach((btn) => btn.remove());
    return clone.innerHTML;
  }

  function setCopiedFeedback(button, resetTimerRef, labelText) {
    if (resetTimerRef.id) {
      clearTimeout(resetTimerRef.id);
    }
    button.classList.add("is-copied");
    button.textContent = "";
    button.appendChild(createCheckIcon());
    const span = document.createElement("span");
    span.textContent = "Copied!";
    button.appendChild(span);

    resetTimerRef.id = setTimeout(() => {
      button.classList.remove("is-copied");
      button.textContent = "";
      button.appendChild(createCopyIcon());
      if (labelText) {
        const defaultSpan = document.createElement("span");
        defaultSpan.textContent = labelText;
        button.appendChild(defaultSpan);
      }
      resetTimerRef.id = null;
    }, 1800);
  }

  function createCopyActionButton(getContent, ariaLabel, visibleLabel) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "action-btn";
    btn.setAttribute("aria-label", ariaLabel);
    btn.setAttribute("title", ariaLabel);

    btn.appendChild(createCopyIcon());
    if (visibleLabel) {
      const span = document.createElement("span");
      span.textContent = visibleLabel;
      btn.appendChild(span);
    }

    const resetTimerRef = { id: null };

    btn.addEventListener("click", async () => {
      const content = getContent();
      if (!content || !content.plainText) return;
      const success = await copyContentToClipboard(
        content.plainText,
        content.htmlText
      );
      if (success) {
        setCopiedFeedback(btn, resetTimerRef, visibleLabel);
      }
    });

    return btn;
  }

  function createEditActionButton(promptText) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "action-btn";
    btn.setAttribute("aria-label", "Edit prompt");
    btn.setAttribute("title", "Edit prompt");
    btn.appendChild(createEditIcon());
    const span = document.createElement("span");
    span.textContent = "Edit";
    btn.appendChild(span);

    btn.addEventListener("click", () => {
      // Restore original prompt into the input box without removing existing messages
      messageInput.value = promptText;
      resizeInput();
      updateSendButtonState();
      messageInput.focus();
      const endPos = messageInput.value.length;
      messageInput.setSelectionRange(endPos, endPos);
    });

    return btn;
  }

  /* ------------------------------------------------------------------------
     Message DOM Helpers
     ------------------------------------------------------------------------ */

  function appendUserMessage(text) {
    welcomeState.classList.add("hidden");

    const row = document.createElement("div");
    row.className = "message-row user";

    const content = document.createElement("div");
    content.className = "message-content";

    const bubble = document.createElement("div");
    bubble.className = "message-bubble";
    bubble.textContent = text;

    const actions = document.createElement("div");
    actions.className = "message-actions";
    actions.appendChild(
      createCopyActionButton(
        () => ({ plainText: text, htmlText: null }),
        "Copy prompt",
        "Copy"
      )
    );
    actions.appendChild(createEditActionButton(text));

    content.appendChild(bubble);
    content.appendChild(actions);
    row.appendChild(content);
    messagesEl.appendChild(row);
    scrollToBottom(true);
  }

  function appendAssistantPlaceholder() {
    const row = document.createElement("div");
    row.className = "message-row assistant";

    const avatar = createAssistantAvatar();

    const content = document.createElement("div");
    content.className = "message-content";

    const bubble = document.createElement("div");
    bubble.className = "message-bubble markdown-body";

    const indicator = document.createElement("div");
    indicator.className = "typing-indicator";
    indicator.setAttribute("aria-label", "Assistant is typing");
    for (let i = 0; i < 3; i++) {
      const dot = document.createElement("span");
      dot.className = "typing-dot";
      indicator.appendChild(dot);
    }
    bubble.appendChild(indicator);

    content.appendChild(bubble);
    row.appendChild(avatar);
    row.appendChild(content);
    messagesEl.appendChild(row);
    scrollToBottom(true);

    return { row, content, bubble };
  }

  function attachAssistantCopyAction(contentEl, bubbleEl, rawMarkdownText) {
    // Ensure we don't attach duplicate action bars
    const existing = contentEl.querySelector(".message-actions");
    if (existing) existing.remove();

    const actions = document.createElement("div");
    actions.className = "message-actions";
    actions.appendChild(
      createCopyActionButton(
        () => ({
          plainText: rawMarkdownText,
          htmlText: buildCleanHtmlForCopy(bubbleEl),
        }),
        "Copy response",
        "Copy"
      )
    );
    contentEl.appendChild(actions);
  }

  function showErrorInBubble(bubble, message, onRetry) {
    bubble.classList.remove("markdown-body");
    bubble.textContent = "";

    const card = document.createElement("div");
    card.className = "error-card";
    card.setAttribute("role", "alert");

    const header = document.createElement("div");
    header.className = "error-header";
    header.appendChild(createAlertIcon());

    const text = document.createElement("span");
    text.textContent = message;
    header.appendChild(text);
    card.appendChild(header);

    if (typeof onRetry === "function") {
      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "retry-btn";
      retryBtn.textContent = "Try again";
      retryBtn.addEventListener("click", onRetry);
      card.appendChild(retryBtn);
    }

    bubble.appendChild(card);
    scrollToBottom(false);
  }

  /* ------------------------------------------------------------------------
     API Streaming & Request Handling
     ------------------------------------------------------------------------ */

  function stopGeneration() {
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
    isGenerating = false;
    updateSendButtonState();
  }

  async function requestAssistantReply(
    userText,
    historySnapshot,
    targetRow,
    targetContent,
    targetBubble
  ) {
    isGenerating = true;
    activeController = new AbortController();
    updateSendButtonState();

    let accumulatedText = "";
    let renderScheduled = false;

    function scheduleRender() {
      if (renderScheduled) return;
      renderScheduled = true;
      requestAnimationFrame(() => {
        renderScheduled = false;
        renderMarkdown(targetBubble, accumulatedText);
        scrollToBottom(false);
      });
    }

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userText,
          history: historySnapshot,
        }),
        signal: activeController.signal,
      });

      if (!response.ok) {
        let errorMessage =
          "I couldn't reach the AI assistant right now. Please try again.";
        try {
          const errData = await response.json();
          if (errData && typeof errData.error === "string") {
            errorMessage = errData.error;
          }
        } catch (_parseErr) {
          // Keep friendly fallback error text
        }
        throw new Error(errorMessage);
      }

      if (!response.body) {
        throw new Error("Streaming is not supported in this browser.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const chunk of events) {
          const lines = chunk.split("\n");
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) continue;
            const jsonText = line.slice(5).trim();
            if (!jsonText) continue;

            let payload;
            try {
              payload = JSON.parse(jsonText);
            } catch (_jsonErr) {
              continue;
            }

            if (payload.type === "delta" && typeof payload.text === "string") {
              accumulatedText += payload.text;
              scheduleRender();
            } else if (payload.type === "error") {
              throw new Error(
                payload.error ||
                  "An error occurred while generating the response."
              );
            }
          }
        }
      }

      if (!accumulatedText.trim()) {
        throw new Error(
          "No response was received. Please try sending your message again."
        );
      }

      renderMarkdown(targetBubble, accumulatedText);
      attachAssistantCopyAction(targetContent, targetBubble, accumulatedText);
      conversation.push({ role: "user", text: userText });
      conversation.push({ role: "assistant", text: accumulatedText });
      scrollToBottom(false);
    } catch (error) {
      if (error && error.name === "AbortError") {
        if (accumulatedText.trim()) {
          renderMarkdown(targetBubble, accumulatedText);
          attachAssistantCopyAction(targetContent, targetBubble, accumulatedText);
          conversation.push({ role: "user", text: userText });
          conversation.push({ role: "assistant", text: accumulatedText });
        } else {
          targetRow.remove();
          if (messagesEl.children.length === 0) {
            welcomeState.classList.remove("hidden");
          }
        }
        return;
      }

      const friendlyMessage =
        error && error.message
          ? error.message
          : "Something went wrong while contacting Gemini AI. Please try again.";

      showErrorInBubble(targetBubble, friendlyMessage, () => {
        if (isGenerating) return;
        targetBubble.classList.add("markdown-body");
        targetBubble.textContent = "";
        const existingActions = targetContent.querySelector(".message-actions");
        if (existingActions) existingActions.remove();
        const indicator = document.createElement("div");
        indicator.className = "typing-indicator";
        indicator.setAttribute("aria-label", "Assistant is typing");
        for (let i = 0; i < 3; i++) {
          const dot = document.createElement("span");
          dot.className = "typing-dot";
          indicator.appendChild(dot);
        }
        targetBubble.appendChild(indicator);
        requestAssistantReply(
          userText,
          historySnapshot,
          targetRow,
          targetContent,
          targetBubble
        );
      });
    } finally {
      activeController = null;
      isGenerating = false;
      updateSendButtonState();
    }
  }

  function submitMessage() {
    const userText = messageInput.value.trim();
    if (!userText || isGenerating) return;

    // Clear input immediately after sending
    messageInput.value = "";
    resizeInput();
    updateSendButtonState();

    const historySnapshot = conversation.slice();
    appendUserMessage(userText);

    const { row, content, bubble } = appendAssistantPlaceholder();
    requestAssistantReply(userText, historySnapshot, row, content, bubble);
  }

  // Initial focus and button state
  updateSendButtonState();
  messageInput.focus();
})();
