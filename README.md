# AI Due Diligence Copilot 🚀

A local, high-performance Retrieval-Augmented Generation (RAG) platform built to accelerate due diligence workflows. Analyze company filings, financial statements, investor presentations, and market reports locally and secure source-backed risk assessments, growth opportunities, and executive summaries in seconds.

## Features

- **Document Ingestion**: Upload PDF and TXT corporate files. Texts are extracted page-by-page, chunked, and embedded locally.
- **Local Embeddings**: Uses HuggingFace's `all-MiniLM-L6-v2` sentence transformers to generate local vector embeddings.
- **Local Vector Database**: Persisted storage using Chroma DB.
- **Source-Backed Intelligence**: Prompts Ollama models (e.g., `llama3`, `qwen2.5-coder:7b`) to analyze the documents and return answers *strictly* grounded in the context, complete with citation tags pointing to specific documents and page numbers.
- **Interactive Q&A Chat**: Query details about debt schedules, covenants, client concentrations, and market share, with highlighted text snippets from source documents.
- **Premium Glassmorphic UI**: High-end dark mode dashboard with animations, drag-and-drop file upload, file status indicators, and side-by-side citations panel.

## Architecture

```mermaid
graph TD
    UI[HTML/CSS/JS Frontend] -->|API Requests| API[FastAPI Server]
    Files[PDF/TXT Files] -->|Upload| UI
    API -->|Ingest / Embed| Chroma[Chroma DB]
    API -->|Ask Question / Analyze| Ollama[Local Ollama LLM]
    Chroma -->|Relevant Passages| API
    Ollama -->|Factual Citations Response| API
```

## Quick Start

### Prerequisites
1. **Ollama**: Make sure you have Ollama running locally.
   - [Download Ollama](https://ollama.com) if you haven't already.
   - Run the service and pull the required models:
     ```bash
     ollama run llama3
     # and/or
     ollama run qwen2.5-coder:7b
     ```
2. **Python**: Python 3.9+ is required.

### Run the App
To install backend requirements, initialize the local environment, and start the server, execute:
```bash
./run.sh
```
The application will start, and the Web UI will be accessible at:
👉 **[http://localhost:8000](http://localhost:8000)**

## File Structure

- `/backend/rag_engine.py`: Text extraction (PyPDF), text splitting, vector indexing (Chroma), and local LLM querying (Ollama).
- `/backend/main.py`: FastAPI server routes handling upload, deletion, document registry, report generation, and interactive chat.
- `/frontend/index.html`: Structuring the visual interface with sidebar controls, tabs, and citation containers.
- `/frontend/styles.css`: Full dark-theme design featuring glassmorphism and responsiveness.
- `/frontend/app.js`: Tab handling, upload listeners, report polling, typing simulations, and citation highlights.
- `/run.sh`: Bash wrapper checking Python environment, checking dependencies, and starting the FastAPI server.
