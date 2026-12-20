# 🚀 ChatPilot – Personal AI Assistant

ChatPilot is a modern, responsive, single-page AI chatbot web application powered by the **Google Gemini API**. It is designed to provide clear, detailed, and beginner-friendly explanations, programming assistance, and general-purpose AI conversations.

Unlike chatbots that provide short or incomplete responses, ChatPilot focuses on delivering well-structured answers with detailed explanations, practical examples, step-by-step instructions, and properly formatted content.

## ✨ Features

- **AI-Powered Conversations:** Get real-time responses using the Google Gemini API.
- **Detailed Explanations:** Receive clear, structured, and beginner-friendly answers.
- **Live Streaming Responses:** AI responses appear progressively as they are generated.
- **Markdown Formatting:** Supports headings, bold text, bullet points, numbered lists, tables, and code blocks.
- **Copy Prompts:** Easily copy your messages.
- **Edit Prompts:** Edit previously sent prompts and generate updated responses.
- **Copy AI Responses:** Copy complete AI-generated answers while preserving readable formatting.
- **Code Copying:** Copy code directly from formatted code blocks.
- **Light and Dark Mode:** Switch between themes with smooth transitions.
- **Responsive Design:** Works across desktop, tablet, and mobile devices.
- **New Chat:** Start a fresh conversation whenever needed.
- **Secure API Integration:** Gemini API requests are handled through the Node.js backend to keep the API key out of frontend code.

## 🎨 UI Design

ChatPilot uses a minimal and modern interface with a custom pastel color palette.

| Mode | Design |
|---|---|
| Light Mode | `#FBEFEF` and `#FFE2E2` |
| Dark Mode | Matching dark color palette |

The interface includes:
- Minimal top navigation bar.
- Theme toggle button.
- Centered ChatPilot title.
- New chat icon.
- Large conversation area.
- Rounded message input box.
- Copy and Edit message actions.
- Footer disclaimer.

## 🛠️ Technologies Used

| Technology | Purpose |
|---|---|
| HTML5 | Website structure |
| CSS3 | Styling and responsive design |
| JavaScript | Frontend functionality |
| Node.js | Backend runtime |
| Express.js | Backend server and API handling |
| Google Gemini API | AI-powered response generation |

## ⚙️ Project Architecture

```text
ChatPilot/
│
├── public/
│   ├── index.html
│   ├── style.css
│   └── script.js
│
├── server.js
├── package.json
├── package-lock.json
├── .env
├── .gitignore
└── README.md
```

*Note: The structure above represents the suggested project organization. Adjust it to match your actual files.*

## 🚀 Getting Started

Follow these steps to run ChatPilot locally.

### 1. Clone the Repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
```

### 2. Navigate to the Project Folder

```bash
cd ChatPilot
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Gemini API Key

1. Visit [Google AI Studio](https://aistudio.google.com/).
2. Generate your Gemini API key.
3. Create a `.env` file in the project root directory.
4. Add your API key:

```env
GEMINI_API_KEY=your_gemini_api_key
```

Never share your API key or commit your `.env` file to GitHub.

### 5. Start the Application

```bash
npm start
```

If your project uses a different start script, use the corresponding command from `package.json`.

### 6. Open in Browser

```text
http://localhost:3000
```

Your ChatPilot application is now ready to use!

## 🔐 Security

- API keys are stored in backend environment variables.
- Gemini API requests are processed through the Express server.
- Secret credentials should never be exposed in frontend JavaScript.
- The `.env` file must be excluded from Git tracking using `.gitignore`.

## 📌 Future Enhancements

- Voice input and speech responses.
- Image-based question answering.
- Multiple Gemini model selection.
- Export conversations as PDF or text.
- Improved code highlighting.
- Conversation persistence.

## ⚠️ Disclaimer

This chatbot can make mistakes. Check important information.

AI-generated responses should be reviewed before being used for important decisions.

## 👩‍💻 Author

**Swapnika Krishna**

Computer Science and Engineering Student

## ⭐ Acknowledgements

- [Google AI Studio](https://aistudio.google.com/) – Gemini API access.
- [Google Gemini](https://gemini.google.com/) – AI technology.
- [Node.js](https://nodejs.org/) – Backend runtime.
- [Express.js](https://expressjs.com/) – Backend framework.

---

**ChatPilot – Ask Questions. Understand Better. Learn Smarter.**
