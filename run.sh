#!/bin/bash

# Exit immediately if a command exits with a non-zero status
set -e

# Get the script's directory
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
cd "$DIR"

echo "================================================================="
echo "       🚀 AI Due Diligence Copilot - Local RAG Platform 🚀       "
echo "================================================================="

# Create data directory if not exists
mkdir -p data

# Check Python version
python3 --version

# Set up Virtual Environment if not exists
if [ ! -d "venv" ]; then
    echo "Creating Python virtual environment..."
    python3 -m venv --system-site-packages venv
fi

# Upgrade pip and install requirements
echo "Verifying backend dependencies..."
./venv/bin/pip install -r requirements.txt

# Inform about Ollama dependency
echo "-----------------------------------------------------------------"
echo "💡 Make sure Ollama is running locally (e.g. 'ollama serve')"
echo "💡 Models required: 'llama3' or 'qwen2.5-coder:7b'"
echo "-----------------------------------------------------------------"

# Launch FastAPI application using Uvicorn
echo "Starting FastAPI backend server..."
exec ./venv/bin/python3 -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
