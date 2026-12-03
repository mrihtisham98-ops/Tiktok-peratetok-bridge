
/* =========================================
   BRO AI ASSISTANT
   Main JavaScript
========================================= */

const $ = (id) => document.getElementById(id);

/* =========================================
   APP STATE
========================================= */

let currentScreen = "voice";
let conversation = [];
let recognition = null;

let isListening = false;
let isSpeaking = false;
let voiceEnabled = true;
let continuousVoice = false;
let recognitionRestartTimer = null;

let availableVoices = [];
let currentRequest = null;

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

const DEFAULT_MODEL = "openai/gpt-oss-120b";

const SYSTEM_PROMPT = `
You are Bro, a friendly, intelligent personal AI assistant.

Your personality:
- Speak naturally and conversationally.
- Be helpful, clear and respectful.
- Understand Roman Urdu, Urdu and English.
- Reply in the language the user uses.
- Keep voice responses natural and easy to understand.
- Do not call yourself Jarvis.
- Your name is Bro.

You are a general personal AI assistant, not a coding-only assistant.
`;

/* =========================================
   SETTINGS
========================================= */

function loadSettings() {
  const apiKey = localStorage.getItem("bro_api_key") || "";
  const provider = localStorage.getItem("bro_provider") || "groq";
  const model = localStorage.getItem("bro_model") || DEFAULT_MODEL;
  const rate = localStorage.getItem("bro_speech_rate") || "1";
  const savedVoice = localStorage.getItem("bro_voice") || "";

  $("apiKey").value = apiKey;
  $("providerSelect").value = provider;
  $("modelSelect").value = model;
  $("speechRate").value = rate;

  if (savedVoice) {
    $("voiceSelect").dataset.savedVoice = savedVoice;
  }

  loadVoices();
}

function saveSettings() {
  const apiKey = $("apiKey").value.trim();
  const provider = $("providerSelect").value;
  const model = $("modelSelect").value;
  const rate = $("speechRate").value;

  if (!apiKey) {
    showToast("Please enter your API key.");
    return;
  }

  localStorage.setItem("bro_api_key", apiKey);
  localStorage.setItem("bro_provider", provider);
  localStorage.setItem("bro_model", model);
  localStorage.setItem("bro_speech_rate", rate);

  showToast("Bro settings saved successfully.");

  $("settingsMessage").textContent =
    "API settings saved successfully on this device.";

  updateConnectionStatus();
}

function toggleApiVisibility() {
  const input = $("apiKey");
  const icon = $("toggleApiKey").querySelector("i");

  if (input.type === "password") {
    input.type = "text";
    icon.className = "fa-solid fa-eye-slash";
  } else {
    input.type = "password";
    icon.className = "fa-solid fa-eye";
  }
}

function getApiKey() {
  return (
    $("apiKey").value.trim() ||
    localStorage.getItem("bro_api_key") ||
    ""
  );
}

function getModel() {
  return $("modelSelect").value ||
    localStorage.getItem("bro_model") ||
    DEFAULT_MODEL;
}

/* =========================================
   CONNECTION STATUS
========================================= */

function updateConnectionStatus() {
  const key = getApiKey();

  if (key) {
    $("connectionText").textContent = "AI Connected";
    $("connectionText").previousElementSibling.style.background =
      "#3ce6b0";
  } else {
    $("connectionText").textContent = "API Not Set";
    $("connectionText").previousElementSibling.style.background =
      "#ff5477";
  }
}

/* =========================================
   SCREEN NAVIGATION
========================================= */

function switchScreen(screen) {
  currentScreen = screen;

  document.querySelectorAll(".screen").forEach((item) => {
    item.classList.remove("active");
  });

  document.querySelectorAll(".nav-item[data-screen]").forEach((item) => {
    item.classList.toggle(
      "active",
      item.dataset.screen === screen
    );
  });

  const screenElement = $(screen + "Screen");

  if (screenElement) {
    screenElement.classList.add("active");
  }

  const titles = {
    voice: ["Voice Assistant", "Your personal intelligent companion"],
    text: ["Text Chat", "Talk to Bro through messages"],
    settings: ["Settings", "Manage your personal assistant"]
  };

  $("pageTitle").textContent = titles[screen][0];
  $("pageSubtitle").textContent = titles[screen][1];

  $("sidebar").classList.remove("open");

  if (screen === "voice") {
    $("chatInput").blur();
  }

  if (screen === "settings") {
    $("apiKey").value = getApiKey();
  }
}

/* =========================================
   MOBILE MENU
========================================= */

function toggleMenu() {
  $("sidebar").classList.toggle("open");
}

/* =========================================
   TOAST
========================================= */

let toastTimeout;

function showToast(message) {
  const toast = $("toast");

  toast.textContent = message;
  toast.classList.add("show");

  clearTimeout(toastTimeout);

  toastTimeout = setTimeout(() => {
    toast.classList.remove("show");
  }, 2600);
}

/* =========================================
   CHAT MESSAGE DISPLAY
========================================= */

function addMessage(text, sender) {
  const messages = $("messages");

  $("chatWelcome").style.display = "none";

  const message = document.createElement("div");
  message.className = "message " + sender;

  const avatar = document.createElement("div");
  avatar.className = "message-avatar";

  const avatarIcon = document.createElement("i");
  avatarIcon.className = sender === "user"
    ? "fa-solid fa-user"
    : "fa-solid fa-atom";

  avatar.appendChild(avatarIcon);

  const content = document.createElement("div");
  content.className = "message-content";

  content.textContent = text;

  message.appendChild(avatar);
  message.appendChild(content);

  messages.appendChild(message);

  messages.scrollTop = messages.scrollHeight;
}

function clearChat() {
  conversation = [];
  $("messages").innerHTML = "";
  $("chatWelcome").style.display = "block";

  showToast("New conversation started.");
}

/* =========================================
   AI REQUEST
========================================= */

async function askBro(userText, source = "text") {
  const apiKey = getApiKey();

  if (!apiKey) {
    showToast("Please add your Groq API key in Settings.");
    switchScreen("settings");
    return;
  }

  const text = userText.trim();

  if (!text) return;

  conversation.push({
    role: "user",
    content: text
  });

  if (source === "text") {
    addMessage(text, "user");
  }

  if (source === "voice") {
    $("voiceStatus").textContent = "You: " + text;
  }

  setVoiceState("thinking");

  if (source === "text") {
    $("sendBtn").disabled = true;
    $("sendBtn").innerHTML =
      '<i class="fa-solid fa-spinner fa-spin"></i>';
  }

  const controller = new AbortController();
  currentRequest = controller;

  try {
    const response = await fetch(GROQ_URL, {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + apiKey
      },

      body: JSON.stringify({
        model: getModel(),

        messages: [
          {
            role: "system",
            content: SYSTEM_PROMPT
          },
          ...conversation.slice(-30)
        ],

        temperature: 0.7,
        max_tokens: 1500
      }),

      signal: controller.signal
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error?.message ||
        "AI request failed: " + response.status
      );
    }

    const reply =
      data.choices?.[0]?.message?.content?.trim();

    if (!reply) {
      throw new Error("Bro returned an empty response.");
    }

    conversation.push({
      role: "assistant",
      content: reply
    });

    if (source === "text") {
      addMessage(reply, "ai");
    }

    $("voiceStatus").textContent = reply;

    if (voiceEnabled) {
      speakReply(reply, source);
    } else {
      setVoiceState("ready");
      if (source === "voice" && continuousVoice) {
        startRecognition();
      }
    }

  } catch (error) {
    if (error.name === "AbortError") {
      return;
    }

    console.error("Bro AI error:", error);

    showToast(error.message || "Something went wrong.");

    $("voiceStatus").textContent =
      "I couldn't complete that request. Please try again.";

    setVoiceState("ready");

    if (source === "voice" && continuousVoice) {
      startRecognition();
    }

  } finally {
    if (currentRequest === controller) {
      currentRequest = null;
    }

    $("sendBtn").disabled = false;
    $("sendBtn").innerHTML =
      '<i class="fa-solid fa-arrow-up"></i>';
  }
}

/* =========================================
   TEXT CHAT
========================================= */

async function sendTextMessage() {
  const input = $("chatInput");
  const text = input.value.trim();

  if (!text) return;

  input.value = "";
  input.style.height = "auto";

  await askBro(text, "text");
}

function handleChatEnter(event) {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendTextMessage();
  }
}

/* =========================================
   TEXT TO SPEECH
========================================= */

function speakReply(text, source = "voice") {
  if (!("speechSynthesis" in window)) {
    setVoiceState("ready");
    return;
  }

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);

  const savedVoice =
    localStorage.getItem("bro_voice") || "";

  const voice = availableVoices.find(
    (item) => item.name === savedVoice
  );

  if (voice) {
    utterance.voice = voice;
  }

  utterance.rate = Number(
    localStorage.getItem("bro_speech_rate") || 1
  );

  utterance.pitch = 1;
  utterance.volume = 1;

  utterance.onstart = () => {
    isSpeaking = true;
    setVoiceState("speaking");
  };

  utterance.onend = () => {
    isSpeaking = false;

    if (continuousVoice && source === "voice") {
      setVoiceState("listening");
      startRecognition();
    } else {
      setVoiceState("ready");
    }
  };

  utterance.onerror = () => {
    isSpeaking = false;

    if (continuousVoice && source === "voice") {
      startRecognition();
    } else {
      setVoiceState("ready");
    }
  };

  window.speechSynthesis.speak(utterance);
}

/* =========================================
   LOAD AVAILABLE VOICES
========================================= */

function loadVoices() {
  if (!("speechSynthesis" in window)) return;

  availableVoices = window.speechSynthesis.getVoices();

  const select = $("voiceSelect");
  const savedVoice = select.dataset.savedVoice ||
    localStorage.getItem("bro_voice") || "";

  select.innerHTML =
    '<option value="">System Default</option>';

  availableVoices.forEach((voice) => {
    const option = document.createElement("option");

    option.value = voice.name;
    option.textContent =
      voice.name + " (" + voice.lang + ")";

    select.appendChild(option);
  });

  select.value = savedVoice;
}

if ("speechSynthesis" in window) {
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

/* =========================================
   VOICE STATE UI
========================================= */

function setVoiceState(state) {
  const screen = $("voiceScreen");

  screen.classList.remove(
    "listening",
    "speaking",
    "thinking"
  );

  const modes = {
    ready: {
      title: "TAP TO TALK",
      status: "I'm ready whenever you need me."
    },

    listening: {
      title: "LISTENING",
      status: "I'm listening. Go ahead..."
    },

    speaking: {
      title: "BRO IS SPEAKING",
      status: "Bro is responding..."
    },

    thinking: {
      title: "THINKING",
      status: "Let me think about that..."
    }
  };

  if (state === "listening" || state === "speaking") {
    screen.classList.add(state);
  }

  $("voiceMode").textContent = modes[state].title;

  if (state === "ready" || state === "listening" ||
      state === "thinking") {
    $("voiceStatus").textContent = modes[state].status;
  }

  $("micIcon").className =
    state === "listening"
      ? "fa-solid fa-ear-listen"
      : state === "speaking"
      ? "fa-solid fa-volume-high"
      : state === "thinking"
      ? "fa-solid fa-spinner fa-spin"
      : "fa-solid fa-microphone";
}

/* =========================================
   SPEECH RECOGNITION
========================================= */

function createRecognition() {
  const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    showToast("Voice recognition is not supported in this browser.");
    return null;
  }

  const instance = new SpeechRecognition();

  instance.lang = "en-US";
  instance.continuous = true;
  instance.interimResults = true;
  instance.maxAlternatives = 1;

  instance.onstart = () => {
    isListening = true;

    if (!isSpeaking) {
      setVoiceState("listening");
    }
  };

  instance.onresult = (event) => {
    let finalText = "";
    let interimText = "";

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const transcript = result[0].transcript;

      if (result.isFinal) {
        finalText += transcript;
      } else {
        interimText += transcript;
      }
    }

    if (interimText.trim()) {
      $("voiceStatus").textContent =
        "Hearing: " + interimText;
    }

    if (finalText.trim()) {
      handleRecognizedSpeech(finalText.trim());
    }
  };

  instance.onerror = (event) => {
    console.warn("Recognition error:", event.error);

    if (
      event.error === "not-allowed" ||
      event.error === "service-not-allowed"
    ) {
      continuousVoice = false;
      isListening = false;

      showToast("Please allow microphone permission.");
      setVoiceState("ready");
    }
  };

  instance.onend = () => {
    isListening = false;

    if (continuousVoice && !isSpeaking) {
      scheduleRecognitionRestart();
    }
  };

  return instance;
}

function startRecognition() {
  if (!continuousVoice) return;

  if (!recognition) {
    recognition = createRecognition();
  }

  if (!recognition) return;

  if (isListening) return;

  try {
    recognition.start();
  } catch (error) {
    console.warn("Recognition start:", error);
  }
}

function stopRecognition() {
  clearTimeout(recognitionRestartTimer);

  if (recognition && isListening) {
    try {
      recognition.stop();
    } catch (error) {
      console.warn(error);
    }
  }

  isListening = false;
}

function scheduleRecognitionRestart() {
  clearTimeout(recognitionRestartTimer);

  recognitionRestartTimer = setTimeout(() => {
    if (continuousVoice && !isSpeaking) {
      startRecognition();
    }
  }, 500);
}

/* =========================================
   HANDLE VOICE INPUT
========================================= */

function handleRecognizedSpeech(text) {
  if (!text.trim()) return;

  // If Bro is speaking, interrupt its speech.
  if (isSpeaking) {
    window.speechSynthesis.cancel();
    isSpeaking = false;
  }

  // Avoid processing another request while AI is thinking.
  if (currentRequest) {
    return;
  }

  stopRecognition();

  askBro(text, "voice");
}

/* =========================================
   START / STOP VOICE SESSION
========================================= */

function toggleVoiceConversation() {
  if (!getApiKey()) {
    showToast("Add your API key in Settings first.");
    switchScreen("settings");
    return;
  }

  if (continuousVoice) {
    endVoiceConversation();
  } else {
    startVoiceConversation();
  }
}

function startVoiceConversation() {
  const supported =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

  if (!supported) {
    showToast("Your browser does not support speech recognition.");
    return;
  }

  continuousVoice = true;

  $("mainMicBtn").innerHTML =
    '<i class="fa-solid fa-microphone-slash"></i>';

  setVoiceState("listening");
  startRecognition();

  showToast("Bro is ready to listen.");
}

function endVoiceConversation() {
  continuousVoice = false;

  stopRecognition();

  if (window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }

  isSpeaking = false;

  if (currentRequest) {
    currentRequest.abort();
    currentRequest = null;
  }

  $("mainMicBtn").innerHTML =
    '<i class="fa-solid fa-microphone"></i>';

  setVoiceState("ready");

  showToast("Voice conversation ended.");
}

/* =========================================
   MUTE / SOUND
========================================= */

function toggleSound() {
  voiceEnabled = !voiceEnabled;

  const button = $("muteBtn");

  if (voiceEnabled) {
    button.innerHTML =
      '<i class="fa-solid fa-volume-high"></i><span>Sound</span>';

    showToast("Bro voice enabled.");
  } else {
    button.innerHTML =
      '<i class="fa-solid fa-volume-xmark"></i><span>Muted</span>';

    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }

    isSpeaking = false;

    showToast("Bro voice muted.");
  }
}

/* =========================================
   NEW CONVERSATION
========================================= */

function newConversation() {
  if (continuousVoice) {
    endVoiceConversation();
  }

  if (currentRequest) {
    currentRequest.abort();
    currentRequest = null;
  }

  clearChat();

  $("voiceStatus").textContent =
    "A fresh conversation. What would you like to discuss?";

  setVoiceState("ready");
}

/* =========================================
   EVENT LISTENERS
========================================= */

document.querySelectorAll(".nav-item[data-screen]")
  .forEach((button) => {
    button.addEventListener("click", () => {
      switchScreen(button.dataset.screen);
    });
  });

$("settingsShortcut").addEventListener("click", () => {
  switchScreen("settings");
});

$("menuBtn").addEventListener("click", toggleMenu);

$("newChatBtn").addEventListener("click", newConversation);

$("saveSettingsBtn").addEventListener("click", saveSettings);

$("toggleApiKey").addEventListener(
  "click",
  toggleApiVisibility
);

$("sendBtn").addEventListener(
  "click",
  sendTextMessage
);

$("chatInput").addEventListener(
  "keydown",
  handleChatEnter
);

$("chatInput").addEventListener("input", () => {
  const input = $("chatInput");

  input.style.height = "auto";
  input.style.height =
    Math.min(input.scrollHeight, 150) + "px";
});

$("voiceBtn").addEventListener(
  "click",
  toggleVoiceConversation
);

$("mainMicBtn").addEventListener(
  "click",
  toggleVoiceConversation
);

$("endVoiceBtn").addEventListener(
  "click",
  endVoiceConversation
);

$("muteBtn").addEventListener(
  "click",
  toggleSound
);

$("chatMicBtn").addEventListener("click", () => {
  if (continuousVoice) {
    endVoiceConversation();
  } else {
    switchScreen("voice");
    startVoiceConversation();
  }
});

$("voiceSelect").addEventListener("change", (event) => {
  localStorage.setItem("bro_voice", event.target.value);
  showToast("Voice preference saved.");
});

$("speechRate").addEventListener("change", (event) => {
  localStorage.setItem(
    "bro_speech_rate",
    event.target.value
  );

  showToast("Speaking speed saved.");
});

$("providerSelect").addEventListener("change", (event) => {
  if (event.target.value !== "groq") {
    event.target.value = "groq";
    showToast("Only Groq is currently configured.");
  }
});

/* =========================================
   APP INITIALIZATION
========================================= */

function initializeBro() {
  loadSettings();

  updateConnectionStatus();

  setVoiceState("ready");

  switchScreen("voice");

  if (!navigator.mediaDevices &&
      !window.SpeechRecognition &&
      !window.webkitSpeechRecognition) {
    console.warn("Advanced voice features may not be available.");
  }

  console.log("Bro AI Assistant initialized.");
}

initializeBro();
