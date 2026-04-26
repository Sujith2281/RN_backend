const API_BASE = "";
let authMode = "login";
let currentToken = null;
let selectedDocumentId = null;

// ===== UTILITIES =====
function showLoading(message = "Loading...") {
    document.getElementById("loadingText").textContent = message;
    document.getElementById("loadingOverlay").classList.add("show");
}

function hideLoading() {
    document.getElementById("loadingOverlay").classList.remove("show");
}

function showNotification(message, type = "success") {
    const notif = document.createElement("div");
    notif.className = `notification ${type}`;
    notif.textContent = message;
    document.body.appendChild(notif);
    setTimeout(() => notif.remove(), 3000);
}

// Check if JWT token is expired
function isTokenExpired(token) {
    try {
        const parts = token.split(".");
        if (parts.length !== 3) return true;
        
        // Decode JWT payload (middle part)
        const payload = JSON.parse(atob(parts[1]));
        
        // Check expiration time
        const now = Math.floor(Date.now() / 1000);
        return payload.exp < now;
    } catch (error) {
        return true;  // Invalid token = expired
    }
}

// ===== AUTH FLOW =====
function toggleAuthMode() {
    authMode = authMode === "login" ? "register" : "login";
    document.getElementById("authTitle").textContent = authMode === "login" ? "Welcome Back" : "Create Account";
    document.getElementById("authBtn").textContent = authMode === "login" ? "Login" : "Register";
    document.getElementById("authSubtitle").textContent = authMode === "login" ? "Login to your account" : "Sign up for a new account";
    document.getElementById("errorMessage").textContent = "";
}

async function handleLogin() {
    const email = document.getElementById("email").value;
    const password = document.getElementById("password").value;

    if (!email || !password) {
        showError("Please fill all fields");
        return;
    }

    const authBtn = document.getElementById("authBtn");
    authBtn.disabled = true;

    try {
        const response = await fetch(`${API_BASE}/auth/${authMode}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password })
        });

        const data = await response.json();

        if (!response.ok) {
            showError(data.detail || "Authentication failed");
            return;
        }

        if (authMode === "login") {
            currentToken = data.access_token;
            localStorage.setItem("token", currentToken);
            localStorage.setItem("userEmail", email);
            showDashboard(email);
        } else {
            showError("Registration successful! Please login.");
            toggleAuthMode();
        }
    } catch (error) {
        showError("Error: " + error.message);
    } finally {
        authBtn.disabled = false;
    }
}

function showError(message) {
    document.getElementById("errorMessage").textContent = message;
}

// ===== DASHBOARD FLOW =====
function showDashboard(email) {
    document.getElementById("authPage").style.display = "none";
    document.getElementById("dashboardPage").style.display = "flex";
    document.getElementById("userEmail").textContent = email;
    document.getElementById("chatMessages").innerHTML = "";
    document.getElementById("chatHeader").textContent = "Select a document to start chatting";
    document.getElementById("chatHeader").classList.add("no-doc");
    document.getElementById("chatInputArea").style.display = "none";
    loadDocuments();
}

async function loadDocuments() {
    try {
        const response = await fetch(`${API_BASE}/chat/documents`, {
            headers: { "Authorization": `Bearer ${currentToken}` }
        });

        if (!response.ok) {
            console.error("Failed to load documents");
            return;
        }

        const documents = await response.json();
        const list = document.getElementById("documentsList");
        list.innerHTML = "";

        if (documents.length === 0) {
            list.innerHTML = "<div style='padding: 15px; color: #999;'>No documents yet</div>";
            return;
        }

        documents.forEach(doc => {
            const div = document.createElement("div");
            div.className = "document-item";
            div.innerHTML = `
                <span class="doc-name" onclick="selectDocument(${doc.id}, '${doc.filename}')">${doc.filename}</span>
                <button class="doc-delete" onclick="deleteDocument(${doc.id})">Delete</button>
            `;
            list.appendChild(div);
        });
    } catch (error) {
        console.error("Error loading documents:", error);
    }
}

function selectDocument(docId, filename) {
    selectedDocumentId = docId;
    
    const docItem = event.target.closest(".document-item");
    document.querySelectorAll(".document-item").forEach(item => item.classList.remove("active"));
    if (docItem) docItem.classList.add("active");
    
    document.getElementById("chatHeader").textContent = `Chat: ${filename}`;
    document.getElementById("chatHeader").classList.remove("no-doc");
    document.getElementById("chatInputArea").style.display = "flex";
    document.getElementById("chatMessages").innerHTML = "";
}

async function handleSendMessage() {
    const input = document.getElementById("questionInput");
    const question = input.value.trim();

    if (!question || !selectedDocumentId) return;

    addMessageToChat(question, "user");
    input.value = "";

    const sendBtn = document.querySelector(".chat-input-area button");
    sendBtn.disabled = true;
    input.disabled = true;

    // Add typing indicator
    const typingDiv = document.createElement("div");
    typingDiv.id = "typingIndicator";
    typingDiv.className = "message assistant";
    typingDiv.innerHTML = `<div class="message-bubble typing-bubble">✓ AI is typing...</div>`;
    document.getElementById("chatMessages").appendChild(typingDiv);
    document.getElementById("chatMessages").scrollTop = document.getElementById("chatMessages").scrollHeight;

    try {
        const response = await fetch(`${API_BASE}/chat`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${currentToken}`
            },
            body: JSON.stringify({
                document_id: selectedDocumentId,
                question: question
            })
        });

        const data = await response.json();

        // Remove typing indicator
        const typingIndicator = document.getElementById("typingIndicator");
        if (typingIndicator) typingIndicator.remove();

        if (!response.ok) {
            addMessageToChat("Error: " + (data.detail || "Failed to get response"), "assistant");
        } else {
            addMessageToChat(data.answer, "assistant");
        }
    } catch (error) {
        // Remove typing indicator
        const typingIndicator = document.getElementById("typingIndicator");
        if (typingIndicator) typingIndicator.remove();
        
        addMessageToChat("Error: " + error.message, "assistant");
    } finally {
        sendBtn.disabled = false;
        input.disabled = false;
        input.focus();
    }
}

function addMessageToChat(text, role) {
    const messagesDiv = document.getElementById("chatMessages");
    const messageDiv = document.createElement("div");
    messageDiv.className = `message ${role}`;
    
    const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    
    messageDiv.innerHTML = `<div class="message-bubble">${text}</div>`;
    messagesDiv.appendChild(messageDiv);
    messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

async function deleteDocument(docId) {
    if (!confirm("Are you sure you want to delete this document?")) return;

    showLoading("Deleting document...");

    try {
        const response = await fetch(`${API_BASE}/chat/documents/${docId}`, {
            method: "DELETE",
            headers: { "Authorization": `Bearer ${currentToken}` }
        });

        if (response.ok) {
            showNotification("Document deleted successfully", "success");
            if (selectedDocumentId === docId) {
                selectedDocumentId = null;
                document.getElementById("chatHeader").textContent = "Select a document to start chatting";
                document.getElementById("chatHeader").classList.add("no-doc");
                document.getElementById("chatInputArea").style.display = "none";
                document.getElementById("chatMessages").innerHTML = "";
            }
            loadDocuments();
        } else {
            showNotification("Failed to delete document", "error");
        }
    } catch (error) {
        showNotification("Error: " + error.message, "error");
    } finally {
        hideLoading();
    }
}

function handleUpload() {
    document.getElementById("fileInput").click();
}

async function uploadFile(event) {
    const file = event.target.files[0];
    if (!file) return;

    showLoading(`Uploading and processing "${file.name}"...`);

    const formData = new FormData();
    formData.append("file", file);

    try {
        const response = await fetch(`${API_BASE}/upload`, {
            method: "POST",
            headers: { "Authorization": `Bearer ${currentToken}` },
            body: formData
        });

        if (response.ok) {
            const data = await response.json();
            showNotification(`File uploaded! ${data.chunks} chunks added.`, "success");
            loadDocuments();
            document.getElementById("fileInput").value = "";
        } else {
            const data = await response.json();
            showNotification("Upload failed: " + (data.detail || "Unknown error"), "error");
        }
    } catch (error) {
        showNotification("Error uploading file: " + error.message, "error");
    } finally {
        hideLoading();
    }
}

function handleLogout() {
    localStorage.removeItem("token");
    localStorage.removeItem("userEmail");
    currentToken = null;
    selectedDocumentId = null;
    document.getElementById("chatMessages").innerHTML = "";
    document.getElementById("authPage").style.display = "flex";
    document.getElementById("dashboardPage").style.display = "none";
    document.getElementById("email").value = "";
    document.getElementById("password").value = "";
    document.getElementById("errorMessage").textContent = "";
    authMode = "login";
}

// ===== ON PAGE LOAD =====
window.addEventListener("load", () => {
    const token = localStorage.getItem("token");
    if (token && !isTokenExpired(token)) {
        currentToken = token;
        const email = localStorage.getItem("userEmail") || "user@example.com";
        showDashboard(email);
    } else {
        // Token expired or invalid - clear localStorage and show login
        localStorage.removeItem("token");
        localStorage.removeItem("userEmail");
        document.getElementById("authPage").style.display = "flex";
        document.getElementById("dashboardPage").style.display = "none";
    }
});

// Allow Enter key to send message
document.addEventListener("keypress", (e) => {
    if (e.key === "Enter" && document.getElementById("questionInput") === document.activeElement) {
        handleSendMessage();
    }
});
