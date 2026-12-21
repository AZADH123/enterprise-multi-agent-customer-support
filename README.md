<div align="center">

# AgentDesk AI

**Enterprise Multi-Agent Customer Support System**

Stateful multi-agent orchestration, grounded policy RAG, thread-isolated semantic memory, layered input guardrails, human-in-the-loop refund approvals, and execution-level observability built on FastAPI, LangGraph, AWS Bedrock, PostgreSQL, and Pinecone.

[![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![LangGraph](https://img.shields.io/badge/LangGraph-Multi--Agent-1C3C3C)](https://langchain-ai.github.io/langgraph/)
[![AWS Bedrock](https://img.shields.io/badge/AWS_Bedrock-Nova_Lite_%7C_Titan_V2-FF9900?logo=amazonaws&logoColor=white)](https://aws.amazon.com/bedrock/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-psycopg3-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Pinecone](https://img.shields.io/badge/Pinecone-Serverless_RAG-000000)](https://www.pinecone.io/)
[![NeMo Guardrails](https://img.shields.io/badge/NVIDIA-NeMo_Guardrails-76B900?logo=nvidia&logoColor=white)](https://github.com/NVIDIA/NeMo-Guardrails)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[Repository](https://github.com/AZADH123/enterprise-multi-agent-customer-support) &middot; [Architecture](#system-architecture) &middot; [API Documentation](#api-documentation) &middot; [Setup Guide](#installation-and-setup) &middot; [Observability](#agent-observability)

</div>

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Application Screenshots](#application-screenshots)
3. [System Architecture](#system-architecture)
4. [Multi-Agent Workflow](#multi-agent-workflow)
5. [Technology Stack](#technology-stack)
6. [Key Features](#key-features)
7. [Repository Structure](#repository-structure)
8. [Installation and Setup](#installation-and-setup)
9. [Environment Variables](#environment-variables)
10. [API Documentation](#api-documentation)
11. [Database Design](#database-design)
12. [Agent Observability](#agent-observability)
13. [Testing](#testing)
14. [Deployment Notes and CI/CD](#deployment-notes-and-cicd)
15. [Roadmap](#roadmap)
16. [Contribution Guidelines](#contribution-guidelines)
17. [Author and Connect](#author-and-connect)
18. [License](#license)

---

## Project Overview

### Business Problem

E-commerce customer support teams handle high volumes of mixed-intent inquiries: order tracking, return and shipping policy questions, cancellation rules, account-specific context recall, and sensitive refund requests. Each inquiry requires a different combination of authoritative data access, policy compliance, and risk control.

### Limitations of Traditional Support Systems

- **Single-prompt chatbots** mix routing, database logic, policy lookup, and refund decisions into one opaque prompt, increasing hallucination risk and making debugging difficult.
- **Keyword-only or rigid IVR flows** cannot combine live order lookup, semantic policy retrieval, and multi-turn conversational context.
- **Uncontrolled automation** risks unauthorized state mutations—such as issuing duplicate refunds or bypassing policy checks—without durable audit trails or human oversight.
- **Poor observability** leaves engineering teams unable to trace which agent, retrieval call, or guardrail decision produced a given response.

### Why Multi-Agent Orchestration

AgentDesk AI separates concerns into a deterministic, checkpointed **LangGraph** state machine backed by specialized nodes:

- **Deterministic control flow** routes requests to only the components needed (for example, skipping policy retrieval for simple order status checks).
- **Grounded data access** isolates transactional reads/writes in PostgreSQL and policy/memory retrieval in separate Pinecone namespaces (`company-policy` and `customer-memory`).
- **Safe financial workflows** pause execution via LangGraph `interrupt()` and PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) until a human reviewer approves or rejects a refund request.
- **Full execution traceability** records structured per-node events in PostgreSQL and integrates optional GlassFlow Rius instrumentation on the API and agent functions.

### Objectives and Practical Use Cases

- Serve as a full-stack reference implementation for enterprise-style multi-agent support workflows.
- Support real-world e-commerce scenarios using seeded synthetic data (`ORD-1001` through `ORD-1010` and 8 policy documents):
  - Checking live order status and amounts (`"Where is order ORD-1002?"`)
  - Answering return, damaged-item, cancellation, and shipping-fee policy questions (`"What is the return window?"`)
  - Extracting and recalling user-declared preferences and facts across turns (`"My name is Alex."` -> `"What is my name?"`)
  - Initiating, pausing, reviewing, and transactionally resolving refund requests (`"I want a refund for ORD-1010."`)
  - Blocking prompt injection, credential-extraction, and approval-bypass attempts before agent execution.

> **Scope Note:** Order records, policy documents, and refund approvals operate on a local/hosted PostgreSQL database using synthetic data (`data/orders.json` and `data/policies.json`). Approving a refund updates the database record only; no external payment gateway is connected.

---

## Application Screenshots

The FastAPI backend serves a zero-dependency multi-view web console (`AgentDesk AI`) built with HTML5, CSS3, and vanilla JavaScript. The console supports both light and dark themes, responsive sidebar navigation, and real-time polling/inspection against the REST API.

### Repository Architecture & CI/CD Diagrams

| System Architecture Diagram | CI/CD Pipeline Diagram |
| :---: | :---: |
| ![System Architecture](docs/Enterprise%20Multi-Agent%20Support%20Architecture.png) | ![CI/CD Pipeline](docs/Enterprise%20Multi-Agent%20Customer%20Support%20System.png) |
| High-level component and data flow overview (`docs/Enterprise Multi-Agent Support Architecture.png`). | GitHub Actions to Amazon ECR and EC2 deployment diagram (`docs/Enterprise Multi-Agent Customer Support System.png`). |

### Web Console Views

| View | Purpose & Interactive Capabilities | Primary API Integrations |
| --- | --- | --- |
| **Customer Chat** | Multi-thread support console with quick-action prompts (`Order status (ORD-1002)`, `Refund ORD-1010`, `Return policy`, `Store memory`), UUID thread loader, inline human-approval controls, and a collapsible right-hand inspector with **Trace**, **Memory**, and **Refunds** tabs plus raw JSON payloads. | `POST /api/chat`, `POST /api/approve`, `GET /api/history/{thread_id}`, `GET /api/events/{thread_id}`, `GET /api/memory/{thread_id}`, `GET /api/refund-requests/{thread_id}` |
| **Agent Monitoring** | Thread selector and manual UUID lookup, trace refresh, and **Export JSON** download. Includes dedicated status cards for Supervisor, Order Agent, Policy Agent, and Approval Agent summarizing last intent, extracted order ID, memory count, lookup results, and payloads. | `GET /api/events/{thread_id}` |
| **LangGraph Execution Topology** | Interactive pipeline view inside Agent Monitoring visualizing per-node execution status across `Guardrails`, `Supervisor`, `Order Agent`, `Policy Agent`, `Approval Agent`, and `Answer Agent`, reconstructed directly from stored thread events. | `GET /api/events/{thread_id}` |
| **Execution Event Logs** | Filterable, searchable chronological event table displaying event kind badges (`supervisor`, `order_agent`, `policy_agent`, `approval_decision`, `answer_agent`, `guardrail_blocked`, `error`), timestamps, raw JSON payload details, and one-click clipboard copy. | `GET /api/events/{thread_id}` |
| **Orders Management** | Transactional order catalog displaying KPI summary cards (`Total Orders`, `Total Value`, `Refunded Orders`, `Delayed / Lost`), status filter pills (`All`, `Delivered`, `Delayed`, `In transit`, `Cancelled`, `Processing`, `Lost in transit`), search, sort controls, and row-level **Ask AI** and **Refund** actions. | `GET /api/orders`, `POST /api/chat` |
| **Refund Approval Dashboard** | Human-in-the-loop review queue displaying KPI counters (`Pending Review`, `Approved`, `Rejected / Held`, `Tracked Threads`), paused LangGraph workflows awaiting a reviewer decision, queue synchronization, and a searchable historical **Refund Requests Audit Log** by thread UUID. | `GET /api/refund-requests/{thread_id}`, `POST /api/approve` |

> **UI Screenshot Assets:** Image files for the six browser console views above are not yet committed to this repository. Once added under `docs/screenshots/`, embed them in a responsive 2-column Markdown table using relative paths (for example, `docs/screenshots/customer-chat.png`, `docs/screenshots/agent-monitoring.png`, `docs/screenshots/orders.png`, `docs/screenshots/event-logs.png`, and `docs/screenshots/refund-approvals.png`).

---

## System Architecture

The actual runtime architecture implemented across `app/main.py`, `app/agents/workflow.py`, `app/services/`, and `app/db.py` is illustrated below.

```mermaid
flowchart TD
    User["Customer / Human Reviewer (Browser Console)"]
    API["FastAPI Application (app/main.py)"]
    Guard["Input Guardrails (app/services/guardrails.py)"]
    Facts["Fact Extraction (app/services/facts.py)"]
    Rius["GlassFlow Rius (Optional @rius.observe)"]

    subgraph Graph["LangGraph StateGraph (app/agents/workflow.py)"]
        Sup["Supervisor Agent"]
        Ord["Order Agent"]
        Pol["Policy Agent"]
        App["Approval Agent (HITL interrupt)"]
        Ans["Answer Agent"]
    end

    subgraph Data["Persistence and Vector Stores"]
        PG["PostgreSQL (orders, messages, events, refund_requests, memory_facts, knowledge_documents, checkpoints)"]
        PC_Pol["Pinecone Namespace: company-policy"]
        PC_Mem["Pinecone Namespace: customer-memory"]
    end

    subgraph AWS["AWS Bedrock"]
        Nova["Amazon Nova Lite (Chat & NeMo Classifier)"]
        Titan["Amazon Titan Embeddings V2 (1024-dim)"]
    end

    User -->|"POST /api/chat"| API
    User -->|"POST /api/approve"| API
    API -->|"Validate input"| Guard
    Guard -.->|"ENABLE_NEMO=true"| Nova
    Guard -->|"Pass"| Facts
    Facts -->|"Upsert facts"| PG
    Facts -->|"Embed & upsert (thread_id scoped)"| Titan
    Titan --> PC_Mem
    Facts -->|"Invoke workflow"| Sup
    API -->|"Command(resume)"| App

    Sup -->|"route: status / refund"| Ord
    Sup -->|"route: policy"| Pol
    Sup -->|"route: memory / general"| Ans
    Sup -->|"Load known facts"| PG
    Sup -->|"Semantic memory search"| PC_Mem

    Ord -->|"Query orders"| PG
    Ord -->|"refund"| Pol
    Ord -->|"status"| Ans

    Pol -->|"RAG search (top_k=4)"| PC_Pol
    Pol -->|"refund and order found"| App
    Pol -->|"policy or missing order"| Ans

    App -->|"record_refund_request / FOR UPDATE lock"| PG
    App -->|"Human decision"| Ans
    App -.->|"approval_required pause"| User

    Ans -->|"memory / general / policy"| Nova
    Ans -->|"Log events & messages"| PG
    Ans -->|"JSON response"| User

    API -.-> Rius
    Graph -.->|"PostgresSaver checkpoints"| PG
```

### Component Responsibilities

| Component | Source File | Actual Implementation & Responsibility |
| --- | --- | --- |
| **Guardrails** | `app/services/guardrails.py`, `rails/config.yml`, `rails/rails.co` | Runs **input validation** in `POST /api/chat` before LangGraph execution. Enforces the 2,000-character limit, checks 7 deterministic regex patterns (instruction overrides, prompt extraction, guardrail/approval bypass, credential leaks, cross-customer data access, admin spoofing), and optionally invokes NVIDIA NeMo Guardrails (`self_check_input`) backed by Amazon Nova Lite when `ENABLE_NEMO=true`. Acts purely as a gatekeeper classifier—benign messages always continue to LangGraph. |
| **Supervisor Agent** | `app/agents/workflow.py` (`supervisor`) | Loads thread-scoped facts from PostgreSQL (`memory_facts`), extracts order IDs matching `\bORD[- ]?(\d{4})\b` (falling back to remembered `order_id`), classifies intent deterministically via `classify()` into `memory`, `refund`, `policy`, `status`, or `general`, queries Pinecone `customer-memory` with a strict `thread_id` filter, logs a `supervisor` event, and routes to the next node. |
| **Order Agent** | `app/agents/workflow.py` (`order_agent`) | Queries PostgreSQL `orders` by `order_id` (`get_order()`), logs an `order_agent` event with `found` and `order_id`, and routes `refund` intents to `policy_agent` or `status` intents straight to `answer_agent`. |
| **Policy Agent** | `app/agents/workflow.py` (`policy_agent`) | Embeds the customer's question using Amazon Titan Embeddings V2 (`1024` dimensions, normalized), retrieves the top 4 matching passages from the Pinecone `company-policy` namespace, logs a `policy_agent` event, and routes `refund` intents (when an order record exists) to `approval_agent` or otherwise to `answer_agent`. |
| **Approval Agent** | `app/agents/workflow.py` (`approval_agent`) | Evaluates order state before pausing: returns `already_refunded` if `refunded=TRUE`, or `needs_return_review` if `delivered=TRUE`. Otherwise creates or reuses a `pending` row in `refund_requests` and suspends execution via LangGraph `interrupt()`. Upon `POST /api/approve`, resumes via `Command(resume={'approved': ...})`, atomically locks both `refund_requests` and `orders` rows (`SELECT ... FOR UPDATE`), updates states, and logs an `approval_decision` event. |
| **Answer Agent** | `app/agents/workflow.py` (`answer_agent`) | Produces the final response and logs an `answer_agent` event (with a 200-character preview). Calls **Amazon Nova Lite** (`temperature=0`) for `memory` (facts + semantic memories + last 20 PostgreSQL messages), `general` (acknowledging known facts), and `policy` (strictly grounded in retrieved passages). Returns deterministic state-grounded responses for `status` and `refund` intents without hallucinating transaction outcomes. |

> **Implementation Alignment Note:** The legacy diagram `docs/Enterprise Multi-Agent Support Architecture.png` depicts separate "Refund Agent" and "Memory Agent" boxes. In the actual codebase (`app/agents/workflow.py`), refund handling is implemented by `approval_agent`, while memory extraction/retrieval runs across `app/services/facts.py`, `app/main.py`, `supervisor`, and `answer_agent`.

---

## Multi-Agent Workflow

### End-to-End Request Lifecycle

1. **Request Submission:** The customer submits a message via the web console or `POST /api/chat` with `question` (1–2,000 characters) and optional `thread_id`. If the thread has an unresolved LangGraph interrupt, FastAPI rejects the message with HTTP `409`.
2. **Input Guardrail Validation:** `validate()` executes length validation, regex checks, and optional NeMo Guardrails classification. Blocked requests record a `guardrail_blocked` event in PostgreSQL and return `"I cannot help with that request."` without invoking the workflow.
3. **Explicit Fact Extraction:** `extract_facts()` scans user input for explicitly declared facts (`name`, `favorite_programming_language`, `order_id`, `notification_preference`). Matched facts are embedded and upserted to Pinecone (`customer-memory`, deterministic SHA-256 ID of `thread_id:key`) and PostgreSQL (`memory_facts`). The user message is then saved to `messages`.
4. **Supervisor Classification & Memory Search:** `supervisor` loads stored facts from PostgreSQL, resolves `order_id`, classifies `intent`, retrieves semantically relevant thread-isolated memories from Pinecone, and logs the `supervisor` event.
5. **Conditional Routing:**
   - `status` -> `order_agent` -> `answer_agent`
   - `refund` -> `order_agent` -> `policy_agent` -> (`approval_agent` if order found) -> `answer_agent`
   - `policy` -> `policy_agent` -> `answer_agent`
   - `memory` / `general` -> `answer_agent`
6. **Transactional Order Lookup:** When routed to `order_agent`, the node fetches live order status, delivery flag, refund flag, and amount from PostgreSQL and records an `order_agent` event.
7. **Policy RAG Retrieval:** When routed to `policy_agent`, the node embeds the query with Titan V2, queries Pinecone `company-policy` (`top_k=4`), and records a `policy_agent` event.
8. **Human-in-the-Loop Approval Pause:** For undelivered, unrefunded orders on a `refund` intent, `approval_agent` persists or reuses a `pending` row in `refund_requests` and triggers a durable LangGraph `interrupt()`. The API responds with `status: "approval_required"`.
9. **Reviewer Decision & Resumption:** When a reviewer calls `POST /api/approve`, FastAPI resumes the checkpointed graph using `Command(resume={'approved': req.approved})`. `decide_refund_request()` updates `refund_requests` and `orders` atomically inside one transaction using row-level locks, records `approval_decision`, and advances to `answer_agent`.
10. **Response Generation & Persistence:** `answer_agent` builds the final answer (calling Bedrock Nova Lite for `memory`, `general`, and `policy`; formatting verified DB outcomes for `status` and `refund`), logs an `answer_agent` event, and FastAPI persists the assistant message in PostgreSQL.

### Human-in-the-Loop Refund Sequence

```mermaid
sequenceDiagram
    actor Customer
    actor Reviewer
    participant UI as Browser Console
    participant API as FastAPI
    participant Graph as LangGraph (PostgresSaver)
    participant DB as PostgreSQL

    Customer->>UI: "I want a refund for ORD-1010"
    UI->>API: POST /api/chat
    API->>API: validate() guardrails & extract_facts()
    API->>Graph: invoke(question, thread_id)
    Graph->>DB: order_agent reads ORD-1010
    Graph->>Graph: policy_agent queries Pinecone
    Graph->>DB: approval_agent creates/reuses pending refund_request
    Graph-->>API: interrupt(refund_approval)
    API-->>UI: 200 approval_required

    Reviewer->>UI: Click Approve / Reject
    UI->>API: POST /api/approve (thread_id, approved)
    API->>Graph: invoke(Command(resume))
    Graph->>DB: SELECT ... FOR UPDATE (refund_requests + orders)
    DB-->>Graph: outcome (approved / rejected / needs_return_review / already_refunded)
    Graph->>DB: Log approval_decision & answer_agent events
    Graph-->>API: Final state
    API->>DB: Save assistant message
    API-->>UI: 200 completed + answer
```

### Supported Intent Routes

| Intent | Trigger Examples | Executed Node Path | Response Strategy |
| --- | --- | --- | --- |
| `status` | `"Where is ORD-1002?"`, `"Check my order status"` | `supervisor` -> `order_agent` -> `answer_agent` | Deterministic formatting from PostgreSQL order row |
| `refund` | `"I want a refund for ORD-1010"`, `"Refund my order"` | `supervisor` -> `order_agent` -> `policy_agent` -> `approval_agent` (if found) -> `answer_agent` | Deterministic decision status after HITL review |
| `policy` | `"What is the return window?"`, `"Damaged item policy"` | `supervisor` -> `policy_agent` -> `answer_agent` | Bedrock Nova Lite grounded strictly in retrieved passages |
| `memory` | `"What is my name?"`, `"Summarize our conversation"` | `supervisor` -> `answer_agent` | Bedrock Nova Lite grounded in facts, memories, and last 20 messages |
| `general` | `"Hello"`, `"My favorite programming language is Python"` | `supervisor` -> `answer_agent` | Bedrock Nova Lite acknowledging user-provided facts |

> **Routing Nuance:** Because `classify()` uses deterministic keyword matching, phrasing matters for refund triggers (for example, phrases such as `"i want a refund"`, `"request a refund"`, `"refund my"`, or `"start a refund"` route to `refund`, whereas `"i want refund"` without `"a"` falls through to `general`).

---

## Technology Stack

| Category | Technology | Role in AgentDesk AI |
| --- | --- | --- |
| **Programming Language** | Python 3.12 | Runtime language for the FastAPI backend, agent graph, and services (`Dockerfile`, `README`). |
| **Agent Orchestration** | LangGraph (`langgraph>=0.2,<2`), LangChain Core (`langchain-core>=0.3,<2`) | Stateful graph execution, conditional routing, human-in-the-loop `interrupt()`/`Command(resume)`, and prompt/message primitives. |
| **LLM Integration** | AWS Bedrock (`langchain-aws>=0.2,<2`, `boto3` via `langchain-aws`), Amazon Nova Lite (`amazon.nova-lite-v1:0`), Amazon Titan Embeddings V2 (`amazon.titan-embed-text-v2:0`) | Response generation for `memory`, `general`, and `policy` intents; NeMo input classification; 1024-dimensional normalized embeddings for RAG and semantic memory. |
| **Backend** | FastAPI (`fastapi>=0.115,<1`), Uvicorn (`uvicorn[standard]>=0.30,<1`), Pydantic Settings (`pydantic-settings>=2,<3`), Jinja2 (`jinja2>=3.1,<4`), `python-dotenv` | Async-capable ASGI REST API, static asset and template serving, request validation, and environment-backed configuration. |
| **Database** | PostgreSQL, `psycopg[binary,pool]>=3.2,<4`, `langgraph-checkpoint-postgres>=2,<4` | Transactional source of truth for orders, messages, events, refund requests, facts, policy documents, and durable LangGraph checkpoints (`PostgresSaver`). |
| **Vector Database** | Pinecone Serverless (`pinecone>=5,<9`) | Cosine-similarity vector store (`1024` dimensions) partitioned into `company-policy` (policy RAG) and `customer-memory` (thread-isolated semantic memory). |
| **Guardrails** | NVIDIA NeMo Guardrails (`nemoguardrails>=0.12,<1`) + Python regex checks | Layered **input** safety screening prior to LangGraph execution (`rails/config.yml`, `rails/rails.co`, `app/services/guardrails.py`). Output guardrails are not currently implemented. |
| **Frontend** | HTML5, CSS3, Vanilla ES6+ JavaScript, Google Fonts (`Inter`, `JetBrains Mono`) | Zero-build-step support console (`app/templates/index.html`, `app/static/app.js`, `app/static/style.css`) with light/dark theme and browser `localStorage` thread registry. |
| **Observability** | GlassFlow Rius (`glassflow-rius>=1,<2`) + PostgreSQL `events` table | `@rius.observe` tracing on API endpoints and workflow nodes (when `RIUS_API_KEY` is set) plus durable JSONB execution events queryable via `/api/events/{thread_id}`. |
| **Development Tools** | `uv` / `pip`, `httpx>=0.27,<1`, Docker, GitHub Actions | Local environment management, dependency installation, container packaging (`Dockerfile`), and CI/CD workflow definition (`.github/workflows/cicd.yaml`). |

---

## Key Features

- **Multi-agent orchestration:** Modular LangGraph `StateGraph` with five specialized nodes (`supervisor`, `order_agent`, `policy_agent`, `approval_agent`, `answer_agent`) and conditional transitions.
- **Contextual conversation memory:** Dual-layer memory combining PostgreSQL (`memory_facts` + last 20 transcript messages) with thread-scoped Pinecone semantic vectors (`customer-memory` namespace filtered by `thread_id`).
- **Retrieval-Augmented Generation (RAG):** Automatic startup embedding and indexing of policy documents (`data/policies.json`) into Pinecone (`company-policy` namespace) using Amazon Titan Embeddings V2 (`1024` dimensions, normalized).
- **Order lookup and tracking:** Live reads against PostgreSQL (`orders` table) with an interactive, filterable Orders Management console view.
- **Refund request handling:** Deduplicated pending refund tracking (`record_refund_request`) with guard conditions for already-refunded and delivered orders.
- **Human-in-the-loop approval:** Durable workflow pause/resume via LangGraph `interrupt()` and `PostgresSaver`, finalized with transactional PostgreSQL row locks (`SELECT ... FOR UPDATE`).
- **Agent execution monitoring:** Dedicated Agent Monitoring view with topology reconstruction, per-agent diagnostic cards, thread lookup, and JSON trace export.
- **Execution event logging:** Structured JSONB audit trail stored in PostgreSQL covering `knowledge_seeded`, `guardrail_blocked`, `supervisor`, `order_agent`, `policy_agent`, `approval_decision`, `answer_agent`, and `error`.
- **Input guardrails:** Deterministic regex blocking plus optional NeMo Guardrails LLM-based input classification (`self_check_input`). Note: input-only; output guardrails are planned in the [Roadmap](#roadmap).
- **Idempotent startup seeding:** Tables use `CREATE TABLE IF NOT EXISTS` and seed rows use `ON CONFLICT DO NOTHING`; Pinecone index creation verifies the 1024-dimension requirement and fails loudly on misconfiguration.

---

## Repository Structure

```text
enterprise-multi-agent-customer-support/
├── .github/
│   └── workflows/
│       └── cicd.yaml                                  # GitHub Actions CI/CD workflow (ECR + EC2)
├── .vscode/
│   └── settings.json                                  # Editor configuration
├── app/
│   ├── __init__.py                                    # Package marker
│   ├── config.py                                      # Pydantic Settings loaded from .env
│   ├── db.py                                          # PostgreSQL connection, DDL, seeding & transactions
│   ├── main.py                                        # FastAPI app, lifespan hooks, API & UI routes
│   ├── agents/
│   │   └── workflow.py                                # LangGraph StateGraph, routing & agent nodes
│   ├── services/
│   │   ├── aws_client.py                              # boto3 bedrock-runtime client factory
│   │   ├── facts.py                                   # Regex extraction of explicit user facts & memory queries
│   │   ├── guardrails.py                              # Regex & NeMo Guardrails input validation
│   │   ├── llm.py                                     # Cached ChatBedrock wrapper for Nova Lite
│   │   └── memory.py                                  # Pinecone index bootstrap, Titan embeddings & namespaces
│   ├── static/
│   │   ├── app.js                                     # Zero-dependency frontend logic & API client (2,011 lines)
│   │   └── style.css                                  # Light/dark theme and responsive dashboard styles
│   └── templates/
│       └── index.html                                 # Jinja2 multi-view web console shell
├── data/
│   ├── orders.json                                    # 10 synthetic e-commerce orders (ORD-1001..ORD-1010)
│   └── policies.json                                  # 8 company policy documents for RAG indexing
├── docs/
│   ├── Enterprise Multi-Agent Customer Support System.png
│   ├── Enterprise Multi-Agent Support Architecture.png
│   ├── Enterprise_Multi_Agent_Customer_Support_Doc.md
│   └── Enterprise_Multi_Agent_Implementation_Order.md
├── rails/
│   ├── config.yml                                     # NeMo Guardrails model & self_check_input prompt
│   └── rails.co                                       # Colang input validation flow
├── .gitignore                                         # Git ignore rules
├── Dockerfile                                         # Python 3.12 container definition (see Deployment Notes)
├── LICENSE                                            # MIT License
├── README.md                                          # Project documentation
├── project_structure.py                               # Utility script to scaffold empty directories/files
├── requirements.txt                                   # Python dependency constraints
└── test.py                                            # Manual AWS Bedrock chat smoke test
```

---

## Installation and Setup

Complete setup instructions for **Windows PowerShell** using [`uv`](https://docs.astral.sh/uv/).

### Prerequisites

- **Python 3.12**
- **[uv](https://docs.astral.sh/uv/getting-started/installation/)** installed and available on `PATH`
- **PostgreSQL 14+** (local instance or hosted service such as Render, Neon, or RDS) with table creation privileges
- **AWS Account** with Amazon Bedrock model access enabled for:
  - `amazon.nova-lite-v1:0`
  - `amazon.titan-embed-text-v2:0`
- **Pinecone Account** and API key (serverless index is auto-created on first startup with dimension `1024`, metric `cosine`)
- Optional: **GlassFlow Rius** API key for external observability tracing

### 1. Clone the Repository

```powershell
git clone https://github.com/AZADH123/enterprise-multi-agent-customer-support.git
cd enterprise-multi-agent-customer-support
```

### 2. Create a Virtual Environment Using `uv`

```powershell
uv venv --python 3.12
.\.venv\Scripts\Activate.ps1
```

> If PowerShell blocks script execution, run `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned` once and retry activation.

### 3. Install Dependencies

```powershell
uv pip install -r requirements.txt
```

### 4. Configure Environment Variables

Create a `.env` file in the repository root using the template in [Environment Variables](#environment-variables) (PowerShell example):

```powershell
New-Item -Path .env -ItemType File -Force
notepad .env
```

Never commit `.env` or real credentials to version control.

### 5. Configure PostgreSQL

Ensure PostgreSQL is running and accessible, then create a database (if you do not already have a hosted `DATABASE_URL`):

```powershell
psql -U postgres -c "CREATE DATABASE agentdesk;"
```

Set `DATABASE_URL` in `.env` using the `psycopg` PostgreSQL URI format:

```dotenv
DATABASE_URL=postgresql://<db_user>:<db_password>@localhost:5432/agentdesk
```

On server startup, `app/db.py` creates all required application tables, LangGraph `PostgresSaver` creates its checkpoint tables, and synthetic orders and policies are seeded idempotently.

### 6. Configure LLM and Vector Credentials

1. In the AWS Bedrock console (matching `AWS_REGION`, default `us-east-1`), confirm model access for `amazon.nova-lite-v1:0` and `amazon.titan-embed-text-v2:0`.
2. Provide either both `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` (plus optional `AWS_SESSION_TOKEN`) in `.env`, or leave both blank to use the standard `boto3` credential chain (for example, AWS CLI profiles or IAM roles).
3. Set `PINECONE_API_KEY` in `.env`. If the index named in `PINECONE_INDEX` does not exist, startup creates a serverless `1024`-dimension cosine index automatically. If it already exists with a different dimension, startup raises a `RuntimeError`.

### 7. Start the Backend

```powershell
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Startup runs the following initialization sequence and fails loudly if PostgreSQL, AWS Bedrock, or Pinecone cannot initialize:

1. Validates `DATABASE_URL`.
2. Creates missing PostgreSQL tables and seeds `data/orders.json` and `data/policies.json`.
3. Initializes GlassFlow Rius if `RIUS_API_KEY` is non-empty.
4. Initializes `PostgresSaver` and runs `checkpointer.setup()`.
5. Compiles the LangGraph `StateGraph`.
6. Creates/verifies the Pinecone index, embeds all 8 policy documents via Titan V2, and upserts them into the `company-policy` namespace.
7. Logs a `knowledge_seeded` event under thread ID `system`.

### 8. Access the Frontend

**No separate frontend server or Node.js build step is required.** FastAPI serves the Jinja2 template (`app/templates/index.html`) and static assets (`app/static/`) from the same process on port `8000`:

| Resource | URL |
| --- | --- |
| AgentDesk AI Web Console | http://localhost:8000 |
| Health Check | http://localhost:8000/api/health |
| Swagger / OpenAPI Docs | http://localhost:8000/docs |
| ReDoc API Docs | http://localhost:8000/redoc |

### 9. Verify Application Functionality

Run these checks in a second PowerShell terminal while Uvicorn is running:

```powershell
# 1. Health check
Invoke-RestMethod -Uri "http://localhost:8000/api/health"

# 2. Order catalog (expect 10 seeded orders)
(Invoke-RestMethod -Uri "http://localhost:8000/api/orders").orders.Count

# 3. Order status chat query
$body = @{ question = "Where is ORD-1002?" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "http://localhost:8000/api/chat" -ContentType "application/json" -Body $body
```

---

## Environment Variables

No `.env.example` file is currently committed in the repository. Use the placeholder template below to create your local `.env` file.

```dotenv
# PostgreSQL (required)
DATABASE_URL=postgresql://user:password@localhost:5432/agentdesk

# AWS Bedrock credentials (omit both to use default boto3 credential chain)
AWS_ACCESS_KEY_ID=your-aws-access-key-id
AWS_SECRET_ACCESS_KEY=your-aws-secret-access-key
AWS_SESSION_TOKEN=
AWS_REGION=us-east-1
BEDROCK_CHAT_MODEL=amazon.nova-lite-v1:0
BEDROCK_EMBED_MODEL=amazon.titan-embed-text-v2:0

# Pinecone vector database
PINECONE_API_KEY=your-pinecone-api-key
PINECONE_INDEX=enterprise-multi-agent
PINECONE_CLOUD=aws
PINECONE_REGION=us-east-1

# Optional GlassFlow Rius observability
RIUS_API_KEY=
RIUS_SERVICE_NAME=enterprise-multi-agent
RIUS_CAPTURE_CONTENT=false

# Input guardrails
ENABLE_NEMO=true
```

### Variable Reference (`app/config.py`)

| Variable | Required | Default | Description |
| --- | :---: | --- | --- |
| `DATABASE_URL` | Yes | `""` | PostgreSQL connection URL for application tables and LangGraph checkpoints. |
| `AWS_ACCESS_KEY_ID` | Conditional | `""` | AWS access key ID. Must be paired with `AWS_SECRET_ACCESS_KEY` if set. |
| `AWS_SECRET_ACCESS_KEY` | Conditional | `""` | AWS secret access key. Must be paired with `AWS_ACCESS_KEY_ID` if set. |
| `AWS_SESSION_TOKEN` | No | `""` | Optional temporary AWS STS session token. |
| `AWS_REGION` | No | `us-east-1` | AWS region for `bedrock-runtime`. |
| `BEDROCK_CHAT_MODEL` | No | `amazon.nova-lite-v1:0` | Bedrock model ID used by `answer_agent` and NeMo Guardrails. |
| `BEDROCK_EMBED_MODEL` | No | `amazon.titan-embed-text-v2:0` | Bedrock model ID for 1024-dim embeddings (RAG and semantic memory). |
| `PINECONE_API_KEY` | Yes | `""` | Pinecone API key; startup fails if missing. |
| `PINECONE_INDEX` | No | `enterprise-multi-agent` | Pinecone serverless index name (auto-created at `1024` dims, cosine). |
| `PINECONE_CLOUD` | No | `aws` | Cloud provider passed to Pinecone `ServerlessSpec`. |
| `PINECONE_REGION` | No | `us-east-1` | Region passed to Pinecone `ServerlessSpec`. |
| `RIUS_API_KEY` | No | `""` | Enables `rius.init()` at startup when provided. |
| `RIUS_SERVICE_NAME` | No | `enterprise-multi-agent` | Service identifier reported to GlassFlow Rius. |
| `RIUS_CAPTURE_CONTENT` | No | `false` | Controls whether Rius records prompt/response content. |
| `ENABLE_NEMO` | No | `true` | Enables NeMo Guardrails `self_check_input` classification in addition to regex rules. |

---

## API Documentation

All endpoints are defined in `app/main.py`. Interactive OpenAPI schemas are served at `/docs` and `/redoc`.

> **Security Warning:** Endpoints currently run without authentication, RBAC, or CORS restrictions. Do not expose `/api/orders`, `/api/memory/{thread_id}`, `/api/history/{thread_id}`, `/api/refund-requests/{thread_id}`, `/api/events/{thread_id}`, or `/api/approve` to the public internet without adding authentication and authorization.

### Endpoint Summary

| Method | Path | Request Body / Params | Responsibility |
| --- | --- | --- | --- |
| `GET` | `/` | — | Renders the AgentDesk AI web console (`index.html`). |
| `POST` | `/api/chat` | `ChatRequest` JSON | Validates input, extracts facts, runs LangGraph, returns final response or approval interrupt. |
| `POST` | `/api/approve` | `ApprovalRequest` JSON | Resumes an interrupted refund workflow with a human decision (`approved: true/false`). |
| `GET` | `/api/health` | — | Returns workflow readiness, active Pinecone index, and memory namespace. |
| `GET` | `/api/knowledge` | — | Lists seeded policy document IDs and titles (`source: "pinecone"`). |
| `GET` | `/api/orders` | — | Lists all order records (`id`, `status`, `amount`, `refunded`) sorted by `id`. |
| `GET` | `/api/history/{thread_id}` | Path: `thread_id` | Returns up to the 12 most recent `{role, content}` messages in chronological order. |
| `GET` | `/api/memory/{thread_id}` | Path: `thread_id` | Returns PostgreSQL `memory_facts` map, namespace, and index name for the thread. |
| `GET` | `/api/events/{thread_id}` | Path: `thread_id` | Returns chronological execution trace events (`kind`, `detail`, `created_at`). |
| `GET` | `/api/refund-requests/{thread_id}` | Path: `thread_id` | Returns refund request records for the thread, newest first. |

### Key Request & Response Schemas

#### `POST /api/chat`

Request (`ChatRequest`):

```json
{
  "question": "Where is ORD-1002?",
  "thread_id": "optional-uuid"
}
```

- `question`: required string, `1`–`2000` characters.
- `thread_id`: optional string (generates a UUIDv4 if omitted).
- **HTTP `409`**: Returned if `thread_id` currently has a pending human approval interrupt.
- **HTTP `500`**: Returned on unhandled workflow failure; an `error` event is recorded in PostgreSQL.

Completed response (`200 OK`):

```json
{
  "thread_id": "86f0da6b-f49d-4715-a996-93849dcb778b",
  "status": "completed",
  "answer": "Order ORD-1002 status: Delayed. Amount: $129.00."
}
```

Approval-required response (`200 OK`, LangGraph paused):

```json
{
  "thread_id": "86f0da6b-f49d-4715-a996-93849dcb778b",
  "status": "approval_required",
  "approval": {
    "type": "refund_approval",
    "request_id": "uuid",
    "order_id": "ORD-1010",
    "amount": 210.0,
    "reason": "A human reviewer must approve this refund request."
  }
}
```

#### `POST /api/approve`

Request (`ApprovalRequest`):

```json
{
  "thread_id": "86f0da6b-f49d-4715-a996-93849dcb778b",
  "approved": true
}
```

- **HTTP `409`**: Returned if the thread has no pending interrupt.
- **HTTP `500`**: Returned if workflow resumption fails.

Completed response (`200 OK`):

```json
{
  "thread_id": "86f0da6b-f49d-4715-a996-93849dcb778b",
  "status": "completed",
  "answer": "The human reviewer approved the refund request. The order record was updated; no payment gateway transfer was executed."
}
```

#### Diagnostic Responses

- `GET /api/health` -> `{"ok": true, "index": "enterprise-multi-agent", "semantic_memory_namespace": "customer-memory"}`
- `GET /api/knowledge` -> `{"documents": [{"id": "refund_policy", "title": "Refund and returns policy"}], "source": "pinecone"}`
- `GET /api/orders` -> `{"orders": [{"id": "ORD-1001", "status": "Delivered", "amount": 49.99, "refunded": false}]}`
- `GET /api/events/{thread_id}` -> `[{"kind": "supervisor", "detail": {"intent": "status", "order_id": "ORD-1002", "memories_found": 0}, "created_at": "2026-12-21T07:04:00+00:00"}]`
- `GET /api/refund-requests/{thread_id}` -> `[{"id": "uuid", "order_id": "ORD-1010", "decision": "pending", "amount": 210.0, "created_at": "...", "decided_at": null}]`

---

## Database Design

PostgreSQL stores all transactional business data, conversation transcripts, execution events, and LangGraph checkpoints. Tables are created in `app/db.py` (`init()`). Relationships between tables are maintained logically by `thread_id` and `order_id` (no SQL `FOREIGN KEY` constraints are declared in the DDL).

```mermaid
erDiagram
    orders {
        TEXT id PK
        TEXT customer
        TEXT status
        NUMERIC amount
        BOOLEAN delivered
        BOOLEAN refunded
    }
    refund_requests {
        UUID id PK
        TEXT thread_id
        TEXT order_id
        TEXT decision
        NUMERIC amount
        TIMESTAMPTZ created_at
        TIMESTAMPTZ decided_at
    }
    messages {
        UUID id PK
        TEXT thread_id
        TEXT role
        TEXT content
        TIMESTAMPTZ created_at
    }
    events {
        UUID id PK
        TEXT thread_id
        TEXT kind
        JSONB detail
        TIMESTAMPTZ created_at
    }
    memory_facts {
        TEXT thread_id PK
        TEXT key PK
        TEXT value
        TIMESTAMPTZ updated_at
    }
    knowledge_documents {
        TEXT id PK
        TEXT title
        TEXT body
        TIMESTAMPTZ created_at
    }

    orders ||--o{ refund_requests : "logical order_id"
    messages }o--o{ events : "logical thread_id"
    messages }o--o{ memory_facts : "logical thread_id"
    messages }o--o{ refund_requests : "logical thread_id"
```

In addition to the 6 tables above, `langgraph-checkpoint-postgres` (`PostgresSaver.setup()`) creates and manages its own checkpoint tables for durable workflow pause/resume across server restarts.

### Seed Data

| Seed File | Target Table | Count | Notes |
| --- | --- | :---: | --- |
| `data/orders.json` | `orders` | 10 | `ORD-1001` through `ORD-1010` (4 Delivered, 2 Delayed, 1 In transit, 1 Cancelled, 1 Processing, 1 Lost in transit; total value `$1,406.48`). Extra JSON fields `days_since_delivery` and `category` are not currently persisted into columns. |
| `data/policies.json` | `knowledge_documents` & Pinecone `company-policy` | 8 | `refund_policy`, `return_window`, `shipping`, `cancellation`, `privacy`, `refund_timing`, `damaged`, `shipping_cost`. |

All seed inserts use `ON CONFLICT (...) DO NOTHING` so repeated startups are idempotent and preserve manual state changes.

### Transactional Refund Workflow

1. `record_refund_request(thread_id, order_id, amount)` checks for an existing `pending` request matching `(thread_id, order_id)` and reuses it to prevent duplicate pending rows.
2. `decide_refund_request(request_id, approved)` executes inside a single PostgreSQL transaction:
   - Acquires row locks (`FOR UPDATE`) on both `refund_requests` and `orders`.
   - Returns the existing decision immediately if `decision != 'pending'` (idempotent against duplicate clicks/retries).
   - Evaluates outcome rules:
     - `approved=true` and `order.refunded=true` -> `already_refunded`
     - `approved=true` and `order.delivered=true` -> `needs_return_review`
     - `approved=true` and not delivered/refunded -> sets `orders.refunded=TRUE, status='Refund approved'` and records `approved`
     - `approved=false` -> records `rejected`
   - Updates `refund_requests.decision` and `decided_at = now()`.

---

## Agent Observability

AgentDesk AI combines built-in PostgreSQL event tracing with optional GlassFlow Rius telemetry.

### Tracked Event Kinds

| Event `kind` | Thread Scope | Payload Fields (`detail` JSONB) | Source |
| --- | --- | --- | --- |
| `knowledge_seeded` | `system` | `indexed`, `namespace` | `app/main.py` (`startup`) |
| `guardrail_blocked` | Active `thread_id` | `reason` | `app/main.py` (`chat`) |
| `supervisor` | Active `thread_id` | `intent`, `order_id`, `memories_found` | `app/agents/workflow.py` |
| `order_agent` | Active `thread_id` | `found`, `order_id` | `app/agents/workflow.py` |
| `policy_agent` | Active `thread_id` | `source` (`"pinecone"`), `matches` | `app/agents/workflow.py` |
| `approval_decision` | Active `thread_id` | `decision`, `order_id` | `app/agents/workflow.py` |
| `answer_agent` | Active `thread_id` | `intent`, `answer_preview` (first 200 chars) | `app/agents/workflow.py` |
| `error` | Active `thread_id` | `error_type`, `message` (first 300 chars) | `app/main.py` (`chat`) |

### Inspecting and Debugging Traces

- **Thread-level trace API:** Fetch all recorded events chronologically with `GET /api/events/{thread_id}`.
- **Live Chat Trace Drawer:** Every message in **Customer Chat** updates the right-side **Trace** tab with expandable raw JSON payloads.
- **Agent Monitoring View:** Select any tracked conversation or paste any backend thread UUID to reconstruct the LangGraph topology, inspect per-agent stats, filter by event kind, search payload JSON, copy individual event payloads, or click **Export JSON** to download the full trace.
- **GlassFlow Rius:** Set `RIUS_API_KEY` in `.env` to enable `@rius.observe` spans on `/api/chat`, `/api/approve`, `supervisor`, `order_agent`, `policy_agent`, `approval_agent`, and `answer_agent`. Leave `RIUS_CAPTURE_CONTENT=false` unless content capture is approved under your privacy policy.

---

## Testing

**No automated test suite (`pytest`, unit tests, or integration tests) is currently present in this repository.** Verification relies on a manual AWS Bedrock smoke test (`test.py`) and API/UI checks.

### Existing Smoke Test

```powershell
# Calls app.services.llm.respond() against your configured AWS Bedrock chat model
python test.py
```

### Manual Verification Commands (PowerShell)

```powershell
# Health check
Invoke-RestMethod "http://localhost:8000/api/health"

# Order lookup
Invoke-RestMethod -Method Post -Uri "http://localhost:8000/api/chat" `
  -ContentType "application/json" `
  -Body (@{ question = "Where is ORD-1002?" } | ConvertTo-Json)

# Policy RAG lookup
Invoke-RestMethod -Method Post -Uri "http://localhost:8000/api/chat" `
  -ContentType "application/json" `
  -Body (@{ question = "What is the damaged item policy?" } | ConvertTo-Json)

# Trigger HITL refund approval flow
$res = Invoke-RestMethod -Method Post -Uri "http://localhost:8000/api/chat" `
  -ContentType "application/json" `
  -Body (@{ question = "I want a refund for ORD-1010" } | ConvertTo-Json)
$res | ConvertTo-Json -Depth 5

# Inspect events for that thread
Invoke-RestMethod "http://localhost:8000/api/events/$($res.thread_id)"

# Approve the paused refund request
Invoke-RestMethod -Method Post -Uri "http://localhost:8000/api/approve" `
  -ContentType "application/json" `
  -Body (@{ thread_id = $res.thread_id; approved = $true } | ConvertTo-Json)
```

### Recommended Manual Test Checklist

- Existing vs. missing order IDs (`ORD-1002` vs. `ORD-9999`)
- Refund handling across order states: undelivered (`ORD-1010`), delivered (`ORD-1001`), and already refunded
- Blocking a second chat message (`409 Conflict`) while approval is pending
- Approving and rejecting duplicate requests without double-refunding
- Thread memory isolation across two distinct `thread_id` values
- Guardrail blocking for prompt injection, credential requests, and approval bypass attempts
- Checkpoint recovery after restarting Uvicorn while a refund request is paused

---

## Deployment Notes and CI/CD

The repository includes a [`Dockerfile`](Dockerfile) and a GitHub Actions workflow ([`.github/workflows/cicd.yaml`](.github/workflows/cicd.yaml)) targeting Amazon ECR and an EC2 self-hosted runner. Reviewers should be aware of the following discrepancies between those deployment files and the current application code:

- `Dockerfile` runs `COPY worker ./worker` and does not copy `data/` or `rails/`. There is no `worker/` directory in this repository, and startup requires both `data/` (seeding) and `rails/` (when `ENABLE_NEMO=true`).
- `.github/workflows/cicd.yaml` runs `python -m compileall -q app worker scripts` (neither `worker/` nor `scripts/` exists), uses Python `3.11` instead of `3.12`, and validates/passes legacy environment variable names (such as `PINECONE_INDEX_NAME`, `EMBED_DIM`, `S3_BUCKET`, `RIUS_DISABLED`, `HITL_ENABLED`, `MEMORY_TURNS`, `PINECONE_READY_TIMEOUT`) rather than the names read by `app/config.py` (`PINECONE_INDEX`, `ENABLE_NEMO`).
- Production deployments should add authentication, RBAC for reviewers, CORS rules, rate limiting, secret management, HTTPS termination, and network restrictions around PostgreSQL and Pinecone before public exposure.

---

## Roadmap

### Implemented

- [x] LangGraph multi-agent orchestration (`supervisor`, `order_agent`, `policy_agent`, `approval_agent`, `answer_agent`)
- [x] PostgreSQL transactional schema, idempotent seeding, and `PostgresSaver` checkpointing
- [x] AWS Bedrock integration (Amazon Nova Lite chat + Amazon Titan Embeddings V2)
- [x] Pinecone serverless RAG (`company-policy`) and thread-isolated semantic memory (`customer-memory`)
- [x] Deterministic regex and optional NVIDIA NeMo Guardrails **input** validation
- [x] Human-in-the-loop refund approval with `FOR UPDATE` transactional row locks
- [x] Multi-view web console (Dashboard, Customer Chat, Agent Monitoring, Orders, Refund Approvals, Settings) with light/dark mode
- [x] PostgreSQL execution event tracing and optional GlassFlow Rius instrumentation

### Planned Enhancements

- [ ] Automated unit and integration test suite (`pytest`) integrated into CI
- [ ] Output guardrails for response-level safety and PII redaction
- [ ] LLM-backed or hybrid intent classification to handle paraphrased refund/policy requests
- [ ] Authentication, role-based access control (RBAC) for human reviewers, and tenant isolation
- [ ] Align `Dockerfile` and `.github/workflows/cicd.yaml` with current directory structure and `app/config.py` variables
- [ ] Persist `days_since_delivery` and `category` fields from `data/orders.json` in PostgreSQL
- [ ] Live payment gateway, CRM, and order-management integrations
- [ ] Streaming model responses (SSE/WebSocket) and multi-language support
- [ ] Commit UI console screenshots to `docs/screenshots/` and embed them in this README

---

## Contribution Guidelines

Contributions, bug reports, and documentation improvements are welcome.

### Branch Naming

- Features: `feature/<short-description>` (e.g., `feature/output-guardrails`)
- Bug fixes: `fix/<short-description>` (e.g., `fix/refund-intent-routing`)
- Documentation: `docs/<short-description>` (e.g., `docs/api-examples`)
- Chores/CI: `chore/<short-description>`

### Development Workflow

1. Fork the repository and clone your fork locally.
2. Create a feature branch from `main`.
3. Set up the environment with `uv` as described in [Installation and Setup](#installation-and-setup).
4. Make focused, minimal changes that follow existing code conventions.
5. Verify your changes against the running FastAPI backend and update `README.md` if configuration, routes, or behavior change.
6. Never commit `.env`, API keys, database passwords, or private customer data.

### Pull Request Process

- Open a pull request against `main` with a concise summary of what changed and why.
- Document manual verification steps (and automated test output once a test suite is added).
- Ensure changes do not break startup seeding, guardrail validation, or human-in-the-loop refund transitions.

---

## Author and Connect

Developed and maintained by **AZADH123**.

- **GitHub:** [https://github.com/AZADH123](https://github.com/AZADH123)
- **LinkedIn:** [https://www.linkedin.com/in/ACoAAETd09kBmikqEB2T22i_IvN2y08tanCCthM](https://www.linkedin.com/in/ACoAAETd09kBmikqEB2T22i_IvN2y08tanCCthM)

Feedback, architectural discussions, issue reports, and collaboration opportunities are always welcome. Feel free to open an issue or reach out on LinkedIn.

---

## License

This project is licensed under the [MIT License](LICENSE).
