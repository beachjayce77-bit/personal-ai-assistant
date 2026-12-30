# My Assistant

A private, local-first personal assistant web app for chatting, planning, and reminders. It uses [Ollama](https://ollama.com/) for AI inference, so prompts are sent to your configured Ollama server rather than a hosted AI API. The web app does not browse the internet; verify current facts with trusted sources.

## Requirements

- Node.js 18 or newer
- [Ollama](https://ollama.com/) running on this computer or reachable on your network
- An Ollama model, for example `llama3.2`

## Run locally

1. Install Ollama, then download a model:

   ```sh
   ollama pull llama3.2
   ```

2. Start the app:

   ```sh
   npm start
   ```

3. Open [http://localhost:3000](http://localhost:3000).

The app defaults to `http://127.0.0.1:11434` for Ollama and `llama3.2` as the model. Override either with environment variables:

```sh
OLLAMA_BASE_URL=http://127.0.0.1:11434 OLLAMA_MODEL=llama3.2 npm start
```

## Features

- Chat with conversation context for the current browser session.
- Create, complete, and delete browser-local reminders.
- Receive reminder notifications while the app is open (if browser notifications are allowed).
- Keep chat and reminder data in your browser; no account or external AI API key is required.

Reminders are stored in browser local storage and are checked while the app is open. They are not a background notification service, and they won’t alert you if the browser is closed.

## Tests

Run the built-in Node.js test runner:

```sh
npm test
```
