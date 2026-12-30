const messagesElement = document.querySelector("#messages");
const form = document.querySelector("#chat-form");
const input = document.querySelector("#chat-input");
const sendButton = document.querySelector("#send-button");
const status = document.querySelector("#connection-status");
const statusLabel = document.querySelector("#status-label");
const reminderList = document.querySelector("#reminder-list");
const dialog = document.querySelector("#reminder-dialog");
const reminderForm = document.querySelector("#reminder-form");
const toast = document.querySelector("#toast");
const conversation = [];
const storageKey = "personal-ai-assistant-reminders";
let reminders = loadReminders();
let toastTimeout;

function loadReminders() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(saved) ? saved.filter((item) =>
      item &&
      typeof item.id === "string" &&
      typeof item.title === "string" &&
      typeof item.due === "string" &&
      typeof item.completed === "boolean"
    ) : [];
  } catch {
    return [];
  }
}

function persistReminders() {
  localStorage.setItem(storageKey, JSON.stringify(reminders));
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => toast.classList.remove("visible"), 3200);
}

function addMessage(role, text, options = {}) {
  const message = document.createElement("div");
  message.className = `message ${role}${options.error ? " message-error" : ""}`;
  if (role === "assistant") {
    const avatar = document.createElement("span");
    avatar.className = "assistant-avatar";
    avatar.textContent = "✦";
    message.append(avatar);
  }
  const content = document.createElement("div");
  content.className = "message-content";
  content.textContent = text;
  message.append(content);
  messagesElement.append(message);
  messagesElement.scrollTop = messagesElement.scrollHeight;
  return message;
}

async function checkConnection() {
  try {
    const response = await fetch("/api/health");
    const result = await response.json();
    status.classList.toggle("connected", result.connected);
    status.classList.toggle("disconnected", !result.connected);
    statusLabel.textContent = result.connected ? `Ollama connected · ${result.model}` : "Ollama not connected";
  } catch {
    status.classList.add("disconnected");
    statusLabel.textContent = "Assistant server unavailable";
  }
}

async function sendMessage(text) {
  const cleanText = text.trim();
  if (!cleanText || sendButton.disabled) return;

  conversation.push({ role: "user", content: cleanText });
  addMessage("user", cleanText);
  input.value = "";
  input.style.height = "auto";
  sendButton.disabled = true;
  const typing = document.createElement("div");
  typing.className = "message assistant";
  typing.innerHTML = '<span class="assistant-avatar">✦</span><span class="typing">Thinking…</span>';
  messagesElement.append(typing);
  messagesElement.scrollTop = messagesElement.scrollHeight;

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: conversation })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Unable to get a response.");
    conversation.push({ role: "assistant", content: result.reply });
    typing.remove();
    addMessage("assistant", result.reply);
  } catch (error) {
    conversation.pop();
    typing.remove();
    addMessage("assistant", error.message, { error: true });
  } finally {
    sendButton.disabled = false;
    input.focus();
  }
}

function formatDue(value) {
  const due = new Date(value);
  if (Number.isNaN(due.getTime())) return "Invalid date";
  return due.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function renderReminders() {
  reminderList.replaceChildren();
  if (reminders.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-reminders";
    empty.textContent = "Nothing on your list yet. Add a reminder when you want a nudge.";
    reminderList.append(empty);
    return;
  }

  for (const reminder of [...reminders].sort((a, b) => a.due.localeCompare(b.due))) {
    const row = document.createElement("div");
    row.className = `reminder-item${reminder.completed ? " completed" : ""}`;
    const checkbox = document.createElement("input");
    checkbox.className = "reminder-check";
    checkbox.type = "checkbox";
    checkbox.checked = reminder.completed;
    checkbox.setAttribute("aria-label", `Mark ${reminder.title} complete`);
    checkbox.addEventListener("change", () => {
      reminders = reminders.map((item) => item.id === reminder.id ? { ...item, completed: checkbox.checked } : item);
      persistReminders();
      renderReminders();
    });
    const details = document.createElement("div");
    details.className = "reminder-details";
    const title = document.createElement("span");
    title.className = "reminder-title";
    title.textContent = reminder.title;
    const due = document.createElement("span");
    due.className = "reminder-due";
    due.textContent = formatDue(reminder.due);
    details.append(title, due);
    const remove = document.createElement("button");
    remove.className = "delete-reminder";
    remove.type = "button";
    remove.setAttribute("aria-label", `Delete ${reminder.title}`);
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      reminders = reminders.filter((item) => item.id !== reminder.id);
      persistReminders();
      renderReminders();
    });
    row.append(checkbox, details, remove);
    reminderList.append(row);
  }
}

function checkDueReminders() {
  const now = Date.now();
  let changed = false;
  reminders = reminders.map((reminder) => {
    if (reminder.completed || reminder.notified || new Date(reminder.due).getTime() > now) return reminder;
    changed = true;
    showToast(`Reminder: ${reminder.title}`);
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("Your reminder", { body: reminder.title });
    }
    return { ...reminder, notified: true };
  });
  if (changed) persistReminders();
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage(input.value);
});

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 110)}px`;
});

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

document.querySelectorAll(".prompt-card").forEach((button) => {
  button.addEventListener("click", () => {
    input.value = button.dataset.prompt;
    input.focus();
    input.style.height = `${Math.min(input.scrollHeight, 110)}px`;
  });
});

document.querySelector("#new-chat").addEventListener("click", () => {
  conversation.length = 0;
  messagesElement.replaceChildren();
  const welcome = document.createElement("div");
  welcome.className = "welcome-message";
  welcome.innerHTML = "<span class=\"assistant-avatar\">✦</span><div><strong>Fresh start.</strong><p>What would you like to work on?</p></div>";
  messagesElement.append(welcome);
  input.focus();
});

document.querySelector("#add-reminder").addEventListener("click", () => {
  const defaultDate = new Date(Date.now() + 60 * 60 * 1000);
  defaultDate.setMinutes(Math.ceil(defaultDate.getMinutes() / 15) * 15, 0, 0);
  reminderForm.elements.due.value = new Date(defaultDate.getTime() - defaultDate.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  dialog.showModal();
  reminderForm.elements.title.focus();
});

function closeDialog() {
  dialog.close();
  reminderForm.reset();
}

document.querySelector("#close-dialog").addEventListener("click", closeDialog);
document.querySelector("#cancel-reminder").addEventListener("click", closeDialog);

reminderForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const due = new Date(reminderForm.elements.due.value);
  const title = reminderForm.elements.title.value.trim();
  if (!title || Number.isNaN(due.getTime())) return;
  reminders.push({ id: crypto.randomUUID(), title, due: due.toISOString(), completed: false, notified: false });
  persistReminders();
  renderReminders();
  closeDialog();
  if ("Notification" in window && Notification.permission === "default") {
    try {
      await Notification.requestPermission();
    } catch {
      showToast("Reminder saved. Browser notifications weren’t enabled.");
    }
  }
  showToast("Reminder saved.");
  checkDueReminders();
});

renderReminders();
checkConnection();
checkDueReminders();
setInterval(checkDueReminders, 30000);
setInterval(checkConnection, 60000);
