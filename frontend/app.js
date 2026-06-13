document.addEventListener("DOMContentLoaded", () => {
    // Initialize Lucide Icons
    lucide.createIcons();

    // DOM Elements
    const tabButtons = document.querySelectorAll(".tab-btn");
    const tabContents = document.querySelectorAll(".tab-content");
    const uploadZone = document.getElementById("upload-zone");
    const fileInput = document.getElementById("file-input");
    const docList = document.getElementById("doc-list");
    const docCount = document.getElementById("doc-count");
    const modelSelect = document.getElementById("model-select");
    const toastContainer = document.getElementById("toast-container");

    // Citation Panel Elements
    const citationsPanel = document.getElementById("citations-panel");
    const citationsList = document.getElementById("citations-list");

    // Analysis Elements
    const summaryBtn = document.getElementById("run-summary-btn");
    const summaryPlaceholder = document.getElementById("summary-placeholder");
    const summaryOutput = document.getElementById("summary-output");
    const summaryText = document.getElementById("summary-text");

    const risksBtn = document.getElementById("run-risks-btn");
    const risksPlaceholder = document.getElementById("risks-placeholder");
    const risksOutput = document.getElementById("risks-output");
    const risksText = document.getElementById("risks-text");

    const growthBtn = document.getElementById("run-growth-btn");
    const growthPlaceholder = document.getElementById("growth-placeholder");
    const growthOutput = document.getElementById("growth-output");
    const growthText = document.getElementById("growth-text");

    // Chat Elements
    const chatForm = document.getElementById("chat-form");
    const chatInput = document.getElementById("chat-input");
    const chatMessages = document.getElementById("chat-messages");
    const chatSendBtn = document.getElementById("chat-send-btn");

    // State Variables
    let documents = {};
    let activeCitations = [];
    let isPolling = false;
    let pollInterval = null;

    // Toast Helper
    function showToast(message, type = "info") {
        const toast = document.createElement("div");
        toast.className = `toast ${type}`;
        
        let iconName = "info";
        if (type === "success") iconName = "check-circle";
        if (type === "error") iconName = "alert-circle";
        
        toast.innerHTML = `
            <i data-lucide="${iconName}"></i>
            <span>${message}</span>
        `;
        toastContainer.appendChild(toast);
        lucide.createIcons({ attrs: { class: 'toast-icon' } });
        
        setTimeout(() => {
            toast.remove();
        }, 5000);
    }

    // Tab Navigation
    tabButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            const targetTab = btn.getAttribute("data-tab");
            
            // Switch tabs
            tabButtons.forEach(b => b.classList.remove("active"));
            tabContents.forEach(c => c.classList.remove("active"));
            
            btn.classList.add("active");
            document.getElementById(targetTab).classList.add("active");

            // Manage citations panel visibility
            if (targetTab === "chat-tab") {
                // Chat has its own citation handling or displays last message's citations
                citationsPanel.classList.add("hidden");
            } else {
                // Update citations panel for the active report tab
                if (activeCitations.length > 0) {
                    citationsPanel.classList.remove("hidden");
                } else {
                    citationsPanel.classList.add("hidden");
                }
            }
        });
    });

    // File Ingestion Logic
    uploadZone.addEventListener("click", () => fileInput.click());
    
    uploadZone.addEventListener("dragover", (e) => {
        e.preventDefault();
        uploadZone.classList.add("dragover");
    });

    uploadZone.addEventListener("dragleave", () => {
        uploadZone.classList.remove("dragover");
    });

    uploadZone.addEventListener("drop", (e) => {
        e.preventDefault();
        uploadZone.classList.remove("dragover");
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            handleFileUpload(files);
        }
    });

    fileInput.addEventListener("change", (e) => {
        if (e.target.files.length > 0) {
            handleFileUpload(e.target.files);
        }
    });

    async function handleFileUpload(files) {
        for (let file of files) {
            const formData = new FormData();
            formData.append("file", file);
            
            showToast(`Uploading ${file.name}...`, "info");
            
            try {
                const response = await fetch("/api/upload", {
                    method: "POST",
                    body: formData
                });
                
                if (response.ok) {
                    showToast(`Successfully uploaded ${file.name}. Processing started...`, "success");
                    fetchDocuments(); // refresh list
                    startPolling();
                } else {
                    const data = await response.json();
                    showToast(`Upload failed: ${data.detail || 'Server error'}`, "error");
                }
            } catch (err) {
                showToast(`Network error uploading file: ${err.message}`, "error");
            }
        }
    }

    // Document Management
    async function fetchDocuments() {
        try {
            const response = await fetch("/api/documents");
            if (response.ok) {
                documents = await response.json();
                renderDocuments();
                
                // If any document is still processing, keep polling
                const hasProcessing = Object.values(documents).some(doc => doc.status === "processing");
                if (hasProcessing) {
                    startPolling();
                } else {
                    stopPolling();
                }
            }
        } catch (err) {
            console.error("Error fetching docs", err);
        }
    }

    function renderDocuments() {
        const docArray = Object.values(documents);
        docCount.textContent = docArray.length;
        
        if (docArray.length === 0) {
            docList.innerHTML = `
                <div class="empty-docs">
                    <i data-lucide="folder-open"></i>
                    <p>No documents uploaded</p>
                </div>
            `;
            lucide.createIcons();
            return;
        }
        
        docList.innerHTML = "";
        docArray.forEach(doc => {
            const isProcessing = doc.status === "processing";
            const isReady = doc.status === "ready";
            const sizeKB = (doc.size / 1024).toFixed(1);
            
            const docItem = document.createElement("div");
            docItem.className = "doc-item";
            docItem.innerHTML = `
                <div class="doc-info">
                    <i data-lucide="file" class="doc-file-icon"></i>
                    <div class="doc-details">
                        <span class="doc-name" title="${doc.name}">${doc.name}</span>
                        <span class="doc-meta">${sizeKB} KB ${isReady && doc.chunks_count ? `• ${doc.chunks_count} chunks` : ''}</span>
                    </div>
                </div>
                <div class="doc-actions">
                    <div class="doc-status">
                        ${isProcessing ? '<div class="spinner"></div>' : ''}
                        ${isReady ? '<i data-lucide="check" class="check"></i>' : ''}
                        ${(!isReady && !isProcessing) ? `<i data-lucide="alert-circle" style="color: var(--danger)" title="${doc.status}"></i>` : ''}
                    </div>
                    <button class="doc-delete-btn" data-filename="${doc.name}">
                        <i data-lucide="trash-2"></i>
                    </button>
                </div>
            `;
            docList.appendChild(docItem);
        });

        // Bind delete events
        document.querySelectorAll(".doc-delete-btn").forEach(btn => {
            btn.addEventListener("click", async (e) => {
                const filename = btn.getAttribute("data-filename");
                if (confirm(`Are you sure you want to delete ${filename}?`)) {
                    showToast(`Deleting ${filename}...`, "info");
                    try {
                        const response = await fetch(`/api/documents/${encodeURIComponent(filename)}`, {
                            method: "DELETE"
                        });
                        if (response.ok) {
                            showToast(`Deleted ${filename}`, "success");
                            fetchDocuments();
                        } else {
                            showToast("Failed to delete document", "error");
                        }
                    } catch (err) {
                        showToast(`Error deleting document: ${err.message}`, "error");
                    }
                }
            });
        });
        
        lucide.createIcons();
    }

    function startPolling() {
        if (isPolling) return;
        isPolling = true;
        pollInterval = setInterval(fetchDocuments, 2000);
    }

    function stopPolling() {
        if (!isPolling) return;
        isPolling = false;
        clearInterval(pollInterval);
    }

    // Citation Rendering & Highlighting
    window.highlightCitation = (index) => {
        const cards = document.querySelectorAll(".citation-card");
        cards.forEach(card => card.classList.remove("highlighted"));
        
        const targetCard = document.getElementById(`citation-card-${index}`);
        if (targetCard) {
            targetCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
            targetCard.classList.add("highlighted");
            
            // Add custom animation styling directly
            targetCard.style.border = "1px solid var(--primary)";
            targetCard.style.boxShadow = "0 0 10px var(--primary-glow)";
            setTimeout(() => {
                targetCard.style.border = "";
                targetCard.style.boxShadow = "";
            }, 3000);
        }
    };

    function renderCitations(sources) {
        activeCitations = sources || [];
        if (activeCitations.length === 0) {
            citationsPanel.classList.add("hidden");
            return;
        }

        const activeTab = document.querySelector(".tab-btn.active").getAttribute("data-tab");
        // Show panel for any tab except chat
        if (activeTab !== "chat-tab") {
            citationsPanel.classList.remove("hidden");
        }
        
        citationsList.innerHTML = "";
        activeCitations.forEach((src, idx) => {
            const card = document.createElement("div");
            card.className = "citation-card";
            card.id = `citation-card-${idx}`;
            card.onclick = () => window.highlightCitation(idx);
            card.innerHTML = `
                <div class="citation-card-header">
                    <span>[Doc ${idx + 1}] ${src.source}</span>
                    <span class="citation-card-badge">Page ${src.page}</span>
                </div>
                <div class="citation-card-body">"${src.snippet}"</div>
            `;
            citationsList.appendChild(card);
        });
    }

    // Markdown Parser (custom helper)
    function parseMarkdown(text, sources) {
        if (!text) return "";
        let html = text;
        
        // Escape HTML
        html = html
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
            
        // Bold Headings (e.g. 1. **Financial Highlights** or ### Section)
        html = html.replace(/\b(\d+)\.\s+\*\*(.*?)\*\*/g, '<h3>$1. $2</h3>');
        html = html.replace(/^###\s+(.*?)$/gm, '<h3>$1</h3>');
        html = html.replace(/^##\s+(.*?)$/gm, '<h2>$1</h2>');
        
        // Bold text
        html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
        
        // Lists
        html = html.replace(/^\s*[-*]\s+(.*?)$/gm, '<div class="bullet-item">• $1</div>');
        
        // Newlines
        html = html.replace(/\n\n/g, '</p><p>');
        html = html.replace(/\n/g, '<br>');
        
        // Wrap
        html = '<p>' + html + '</p>';
        
        // Citations matching [Doc X]
        html = html.replace(/\[Doc\s+(\d+)\]/g, (match, p1) => {
            const index = parseInt(p1) - 1;
            if (sources && sources[index]) {
                return `<span class="citation-tag" onclick="highlightCitation(${index})">[Doc ${p1}]</span>`;
            }
            return match;
        });
        
        return html;
    }

    // Run Analytics Helper
    async function runAnalysis(endpoint, placeholderEl, outputEl, textEl, buttonEl, buttonText) {
        const model = modelSelect.value;
        const origContent = buttonEl.innerHTML;
        
        // Set loading states
        buttonEl.disabled = true;
        buttonEl.innerHTML = `<div class="spinner" style="width: 14px; height: 14px; display: inline-block; border: 2px solid transparent; border-top-color: white; border-radius: 50%; animation: spin 1s linear infinite; margin-right: 8px;"></div> Running...`;
        
        placeholderEl.innerHTML = `
            <div class="loading-container">
                <div class="spinner-large"></div>
                <p>Analyzing filings using <strong>${model}</strong>...</p>
                <p style="font-size: 0.8rem; color: var(--text-muted);">This may take a few seconds to retrieve and process local embeddings...</p>
            </div>
        `;
        placeholderEl.classList.remove("hidden");
        outputEl.classList.add("hidden");
        citationsPanel.classList.add("hidden");

        try {
            const response = await fetch(`/api/analyze/${endpoint}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ model })
            });

            if (response.ok) {
                const data = await response.json();
                
                // Show output & render citations
                placeholderEl.classList.add("hidden");
                outputEl.classList.remove("hidden");
                
                // Typing effect simulation
                textEl.innerHTML = "";
                let index = 0;
                const parsedHtml = parseMarkdown(data.answer, data.sources);
                
                // Render citations panel
                renderCitations(data.sources);
                
                // Fast text insertion (or chunk-based typewriter for long outputs)
                textEl.innerHTML = parsedHtml;
                
            } else {
                const errData = await response.json();
                placeholderEl.innerHTML = `
                    <div class="results-placeholder" style="color: var(--danger)">
                        <i data-lucide="alert-circle" style="color: var(--danger)"></i>
                        <p>Analysis failed: ${errData.detail || 'Internal server error'}</p>
                    </div>
                `;
                lucide.createIcons();
            }
        } catch (err) {
            placeholderEl.innerHTML = `
                <div class="results-placeholder" style="color: var(--danger)">
                    <i data-lucide="wifi-off" style="color: var(--danger)"></i>
                    <p>Network error connecting to API: ${err.message}</p>
                </div>
            `;
            lucide.createIcons();
        } finally {
            buttonEl.disabled = false;
            buttonEl.innerHTML = origContent;
        }
    }

    // Analytics Button Listeners
    summaryBtn.addEventListener("click", () => {
        runAnalysis("summary", summaryPlaceholder, summaryOutput, summaryText, summaryBtn);
    });

    risksBtn.addEventListener("click", () => {
        runAnalysis("risks", risksPlaceholder, risksOutput, risksText, risksBtn);
    });

    growthBtn.addEventListener("click", () => {
        runAnalysis("growth", growthPlaceholder, growthOutput, growthText, growthBtn);
    });

    // Chat Interactivity
    chatForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const question = chatInput.value.trim();
        if (!question) return;

        const model = modelSelect.value;
        chatInput.value = "";
        
        // Append user message
        const userMsg = document.createElement("div");
        userMsg.className = "message user";
        userMsg.innerHTML = `
            <div class="message-bubble">
                <p>${escapeHTML(question)}</p>
            </div>
        `;
        chatMessages.appendChild(userMsg);
        chatMessages.scrollTop = chatMessages.scrollHeight;

        // Append assistant typing bubble
        const typingMsg = document.createElement("div");
        typingMsg.className = "message assistant typing";
        typingMsg.innerHTML = `
            <div class="message-bubble">
                <div class="loading-container" style="padding: 0.5rem 0;">
                    <div class="spinner" style="width: 16px; height: 16px; border: 2px solid transparent; border-top-color: var(--primary); border-radius: 50%; animation: spin 1s linear infinite;"></div>
                </div>
            </div>
        `;
        chatMessages.appendChild(typingMsg);
        chatMessages.scrollTop = chatMessages.scrollHeight;

        chatSendBtn.disabled = true;

        try {
            const response = await fetch("/api/chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ question, model })
            });

            typingMsg.remove(); // Remove spinner

            if (response.ok) {
                const data = await response.json();
                
                const assistantMsg = document.createElement("div");
                assistantMsg.className = "message assistant";
                
                // Parse markdown & embed citations
                const formattedText = parseMarkdown(data.answer, data.sources);
                
                // Format citations panel view specifically for the last message
                renderCitations(data.sources);
                
                assistantMsg.innerHTML = `
                    <div class="message-bubble">
                        ${formattedText}
                    </div>
                `;
                chatMessages.appendChild(assistantMsg);
            } else {
                const errData = await response.json();
                const errorMsg = document.createElement("div");
                errorMsg.className = "message system";
                errorMsg.innerHTML = `
                    <div class="message-bubble" style="color: var(--danger); background: rgba(239, 68, 68, 0.05); border-color: rgba(239, 68, 68, 0.15)">
                        <p>Error: ${errData.detail || 'Internal server error'}</p>
                    </div>
                `;
                chatMessages.appendChild(errorMsg);
            }
        } catch (err) {
            typingMsg.remove();
            const errorMsg = document.createElement("div");
            errorMsg.className = "message system";
            errorMsg.innerHTML = `
                <div class="message-bubble" style="color: var(--danger)">
                    <p>Network Error: Failed to contact assistant. (${err.message})</p>
                </div>
            `;
            chatMessages.appendChild(errorMsg);
        } finally {
            chatSendBtn.disabled = false;
            chatMessages.scrollTop = chatMessages.scrollHeight;
        }
    });

    function escapeHTML(str) {
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
    }

    // Init Page Run
    fetchDocuments();
});
