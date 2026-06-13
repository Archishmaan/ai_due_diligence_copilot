import os
import json
import datetime
from pypdf import PdfReader
from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain_chroma import Chroma
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_ollama import OllamaLLM
from langchain.docstore.document import Document

PERSIST_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "chroma_db")
DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")
REGISTRY_PATH = os.path.join(DATA_DIR, "registry.json")

# Make sure directories exist
os.makedirs(PERSIST_DIR, exist_ok=True)
os.makedirs(DATA_DIR, exist_ok=True)

# Initialize Embeddings (locally cached)
print("Initializing local HuggingFace embedding model (all-MiniLM-L6-v2)...")
embedding_function = HuggingFaceEmbeddings(model_name="all-MiniLM-L6-v2")

# Initialize Chroma Store
vector_store = Chroma(
    persist_directory=PERSIST_DIR,
    embedding_function=embedding_function,
    collection_name="due_diligence_collection"
)

def get_registry():
    if not os.path.exists(REGISTRY_PATH):
        return {}
    try:
        with open(REGISTRY_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}

def save_registry(registry):
    with open(REGISTRY_PATH, "w", encoding="utf-8") as f:
        json.dump(registry, f, indent=2)

def extract_text_from_pdf(file_path: str, source_name: str) -> list:
    """Parses a PDF file and returns a list of LangChain Document chunks with page number metadata."""
    reader = PdfReader(file_path)
    docs = []
    splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=150)
    
    for page_num, page in enumerate(reader.pages):
        text = page.extract_text()
        if text and text.strip():
            chunks = splitter.split_text(text)
            for i, chunk in enumerate(chunks):
                docs.append(Document(
                    page_content=chunk,
                    metadata={
                        "source": source_name,
                        "page": page_num + 1,
                        "chunk_id": f"{source_name}_p{page_num+1}_{i}"
                    }
                ))
    return docs

def extract_text_from_txt(file_path: str, source_name: str) -> list:
    """Parses a TXT file and returns a list of LangChain Document chunks."""
    with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
        text = f.read()
    
    splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=150)
    chunks = splitter.split_text(text)
    docs = []
    for i, chunk in enumerate(chunks):
        docs.append(Document(
            page_content=chunk,
            metadata={
                "source": source_name,
                "page": 1,
                "chunk_id": f"{source_name}_chunk_{i}"
            }
        ))
    return docs

def process_and_add_file(file_path: str, filename: str):
    """Processes a file, generates chunks, and adds it to the Chroma vector DB."""
    registry = get_registry()
    registry[filename] = {
        "name": filename,
        "size": os.path.getsize(file_path),
        "upload_time": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "status": "processing"
    }
    save_registry(registry)
    
    try:
        if filename.lower().endswith(".pdf"):
            docs = extract_text_from_pdf(file_path, filename)
        elif filename.lower().endswith(".txt"):
            docs = extract_text_from_txt(file_path, filename)
        else:
            # Try to read as plain text fallback
            docs = extract_text_from_txt(file_path, filename)
            
        if docs:
            vector_store.add_documents(docs)
            registry[filename]["status"] = "ready"
            registry[filename]["chunks_count"] = len(docs)
        else:
            registry[filename]["status"] = "failed (no text extracted)"
            
    except Exception as e:
        print(f"Error processing document {filename}: {e}")
        registry[filename]["status"] = f"failed ({str(e)})"
        
    save_registry(registry)

def delete_file_from_db(filename: str):
    """Deletes all document chunks matching the source filename from Chroma and file registry."""
    # Chroma DB langchain wrapper doesn't have direct delete by metadata filter easily,
    # but we can get IDs for matching sources and delete them.
    try:
        results = vector_store.get(where={"source": filename})
        if results and results["ids"]:
            vector_store.delete(ids=results["ids"])
            
        # Remove from local data directory if exists
        local_path = os.path.join(DATA_DIR, filename)
        if os.path.exists(local_path):
            os.remove(local_path)
            
        # Update registry
        registry = get_registry()
        if filename in registry:
            del registry[filename]
        save_registry(registry)
        return True
    except Exception as e:
        print(f"Error deleting document {filename}: {e}")
        return False

def format_context(documents) -> str:
    """Formats retrieved document chunks with clear citation tags."""
    formatted_chunks = []
    for i, doc in enumerate(documents):
        source = doc.metadata.get("source", "Unknown Document")
        page = doc.metadata.get("page", 1)
        formatted_chunks.append(
            f"[Doc {i+1}] Source: {source} (Page {page})\nContent:\n{doc.page_content}"
        )
    return "\n\n---\n\n".join(formatted_chunks)

def generate_rag_response(prompt_template: str, search_query: str, model_name: str = "llama3", k: int = 8) -> dict:
    """Retrieves context and queries Ollama to construct a response."""
    registry = get_registry()
    active_docs = [k for k, v in registry.items() if v.get("status") == "ready"]
    
    if not active_docs:
        return {
            "answer": "No documents have been uploaded and processed yet. Please upload files in the sidebar first.",
            "sources": []
        }
        
    # Search Chroma DB
    docs = vector_store.similarity_search(search_query, k=k)
    
    if not docs:
        return {
            "answer": "I couldn't find any relevant passages in the database. Try uploading more relevant documents or adjusting your query.",
            "sources": []
        }
        
    context = format_context(docs)
    
    # Setup Ollama LLM
    try:
        llm = OllamaLLM(model=model_name, temperature=0.2)
        full_prompt = prompt_template.format(context=context)
        response = llm.invoke(full_prompt)
        
        # Build cited sources metadata
        sources_list = []
        for doc in docs:
            src = {
                "source": doc.metadata.get("source", "Unknown"),
                "page": doc.metadata.get("page", 1),
                "snippet": doc.page_content[:150] + "..."
            }
            if src not in sources_list:
                sources_list.append(src)
                
        return {
            "answer": response.strip(),
            "sources": sources_list
        }
    except Exception as e:
        return {
            "answer": f"Error running LLM ({model_name}): {str(e)}. Make sure Ollama is running (`ollama serve`) and you have pulled the model (`ollama pull {model_name}`).",
            "sources": []
        }

def get_executive_summary(model_name: str = "llama3") -> dict:
    prompt = (
        "You are an expert investment banker and due diligence analyst. "
        "Review the provided corporate filings and documents to compile a comprehensive Executive Summary. "
        "Your summary must be objective, data-backed, and cite the source documents (using [Doc X] notation) for every major claim.\n\n"
        "Context from Documents:\n{context}\n\n"
        "Provide a detailed Executive Summary structured with the following headings:\n"
        "1. **Company Overview & Mission**: Core business, market position, and central objectives.\n"
        "2. **Financial Highlights**: Revenue, profitability, margins, and key financial trends mentioned.\n"
        "3. **Operational Milestones**: Key accomplishments, products, client acquisitions, or strategic partnerships.\n"
        "4. **Strategic Outlook**: Future direction, product roadmaps, and primary initiatives.\n\n"
        "Strict Rule: Rely ONLY on the facts in the Context. If a section cannot be compiled due to lack of info, state 'No sufficient information in provided documents.' "
        "At the end of your response, provide a list of cited documents."
    )
    # Search broadly for company profiles, financials, and summaries
    return generate_rag_response(prompt, "executive summary financial highlights company strategy overview", model_name, k=10)

def get_risk_assessment(model_name: str = "llama3") -> dict:
    prompt = (
        "You are an expert due diligence auditor and risk manager. "
        "Analyze the provided documents to identify key risks, liabilities, or operational red flags. "
        "Cite the source documents (using [Doc X] notation) for every issue identified.\n\n"
        "Context from Documents:\n{context}\n\n"
        "Provide a detailed Risk Assessment report structured with the following headings:\n"
        "1. **Financial Risks**: Debt, cash flow challenges, margin pressures, or revenue concentration.\n"
        "2. **Operational & Legal Risks**: Supply chain vulnerability, litigation, intellectual property issues, or executive turnover.\n"
        "3. **Market & Competitive Risks**: Competitor tailwinds, declining market share, regulatory updates, or macro headwinds.\n"
        "4. **Strategic Red Flags**: Dubious assumptions, aggressive timelines, or potential conflicts of interest.\n\n"
        "Strict Rule: Identify risks ONLY based on explicit facts or statements from the Context. Do not invent hypothetical risks unless they are mentioned. "
        "At the end of your response, list the cited documents."
    )
    return generate_rag_response(prompt, "risk factors litigation financial concerns liabilities threats competition", model_name, k=10)

def get_growth_opportunities(model_name: str = "llama3") -> dict:
    prompt = (
        "You are a venture capitalist and strategy consultant. "
        "Review the documents to find growth drivers, expansion opportunities, and investment potential. "
        "Cite source documents (using [Doc X] notation) for every opportunity proposed.\n\n"
        "Context from Documents:\n{context}\n\n"
        "Provide a Growth & Opportunities Report structured with the following headings:\n"
        "1. **Market Expansion**: New regions, customer segments, or unexplored verticals.\n"
        "2. **Product Innovation & R&D**: Upcoming products, patents, technology advantages, or pipeline improvements.\n"
        "3. **Financial Tailwinds**: Growth margins, cost savings, synergy potential, or revenue expansion models.\n"
        "4. **Strategic Initiatives**: M&A targets, key hires, channel partnerships, or scaling capabilities.\n\n"
        "Strict Rule: Base opportunities ONLY on the plans, assets, and projections mentioned in the Context. "
        "At the end of your response, list the cited documents."
    )
    return generate_rag_response(prompt, "growth strategy product expansion partnerships revenue drivers innovation", model_name, k=10)

def ask_interactive_question(question: str, model_name: str = "llama3") -> dict:
    prompt = (
        "You are a helpful and precise due diligence assistant.\n"
        "Answer the question based ONLY on the context provided below. "
        "Always cite the source documents (e.g. [Doc X]) when making claims. "
        "If the context does not contain enough information to answer, reply with: "
        "'The provided documents do not contain enough information to answer this question.'\n\n"
        "Context from Documents:\n{context}\n\n"
        f"Question: {question}\n\n"
        "Answer:"
    )
    return generate_rag_response(prompt, question, model_name, k=6)
