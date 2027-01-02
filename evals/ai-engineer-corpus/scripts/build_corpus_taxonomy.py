#!/usr/bin/env python3
"""Build a weighted Staff/Senior AI Engineer taxonomy & rubric from the CareerOS JD corpus."""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

FRONTIER_COMPANIES = (
    "anthropic",
    "openai",
    "deepmind",
    "xai",
    "google",
    "meta",
    "amazon",
    "microsoft",
    "nvidia",
    "databricks",
    "snowflake",
    "scale",
)

# 8 pillars, ~90 canonical skills/signals with strict word-boundary patterns to avoid false positives.
PILLARS: list[dict] = [
    {
        "id": "languages_core_cs",
        "name": "Languages & Core Systems",
        "skills": [
            {
                "id": "python",
                "label": "Python",
                "patterns": [r"\bpython\b"],
                "lane": "core",
            },
            {
                "id": "typescript_js",
                "label": "TypeScript / JavaScript",
                "patterns": [r"\btypescript\b", r"\bjavascript\b", r"\bnode\.?js\b"],
                "lane": "core",
            },
            {
                "id": "go_golang",
                "label": "Go / Golang",
                "patterns": [
                    r"\bgolang\b",
                    r"\bgo\s+programming\b",
                    r"\bin\s+go\b",
                    r"(?:python|java|rust|c\+\+|typescript|node\.js|scala)\s*(?:/|,|or|and)\s*go\b",
                    r"\bgo\s*(?:/|,)\s*(?:python|java|rust|c\+\+|typescript)\b",
                ],
                "lane": "systems",
            },
            {
                "id": "cpp",
                "label": "C / C++",
                "patterns": [r"(?<![a-z0-9])c\+\+(?![a-z0-9])", r"\bc/c\+\+\b"],
                "lane": "infra",
            },
            {
                "id": "java",
                "label": "Java",
                "patterns": [r"\bjava\b(?!script)"],
                "lane": "systems",
            },
            {
                "id": "rust",
                "label": "Rust",
                "patterns": [
                    r"\brust\b(?!\s+(?:belt|proofing))",
                ],
                "lane": "infra",
            },
            {
                "id": "sql",
                "label": "SQL",
                "patterns": [r"\bsql\b", r"\bpostgresql\b", r"\bmysql\b", r"\bsnowflake\b"],
                "lane": "core",
            },
            {
                "id": "distributed_systems",
                "label": "Distributed Systems",
                "patterns": [
                    r"\bdistributed systems?\b",
                    r"\bdistributed architecture\b",
                    r"\bfault[- ]tolerant\b",
                    r"\bhigh availability\b",
                    r"\b99\.9\d?%\s*availability\b",
                ],
                "lane": "core",
            },
            {
                "id": "system_design",
                "label": "System Design & Architecture",
                "patterns": [
                    r"\bsystem design\b",
                    r"\bsoftware architecture\b",
                    r"\bsystems architecture\b",
                    r"\barchitect(?:ed|ing|ural)?\b",
                ],
                "lane": "core",
            },
            {
                "id": "apis_grpc_rest",
                "label": "REST / gRPC / GraphQL APIs",
                "patterns": [
                    r"\brest(?:ful)?\s*apis?\b",
                    r"\bgrpc\b",
                    r"\bgraphql\b",
                    r"\bapi design\b",
                    r"\bfastapi\b",
                ],
                "lane": "core",
            },
            {
                "id": "concurrency_async",
                "label": "Concurrency / Async Programming",
                "patterns": [
                    r"\bconcurrency\b",
                    r"\bconcurrent\b",
                    r"\basync(?:io|hronous)?\b",
                    r"\bmultithread(?:ed|ing)?\b",
                ],
                "lane": "systems",
            },
        ],
    },
    {
        "id": "llm_agentic_systems",
        "name": "LLM & Agentic AI Systems",
        "skills": [
            {
                "id": "llms_foundation_models",
                "label": "LLMs & Foundation Models",
                "patterns": [
                    r"\bllms?\b",
                    r"\blarge language models?\b",
                    r"\bfoundation models?\b",
                    r"\bgenerative ai\b",
                    r"\bgenai\b",
                ],
                "lane": "applied",
            },
            {
                "id": "agentic_orchestration",
                "label": "Agentic AI / Multi-Agent Orchestration",
                "patterns": [
                    r"\bagentic\b",
                    r"\bai agents?\b",
                    r"\bmulti[- ]agent\b",
                    r"\bautonomous agents?\b",
                    r"\bagent orchestration\b",
                    r"\bagentic workflows?\b",
                ],
                "lane": "applied",
            },
            {
                "id": "rag",
                "label": "RAG (Retrieval-Augmented Generation)",
                "patterns": [
                    r"\brag\b",
                    r"\bretrieval[- ]augmented generation\b",
                    r"\bretrieval[- ]augmented\b",
                ],
                "lane": "applied",
            },
            {
                "id": "tool_use_function_calling",
                "label": "Tool Use & Function Calling",
                "patterns": [
                    r"\btool[- ]calling\b",
                    r"\bstructured tool calling\b",
                    r"\bfunction[- ]calling\b",
                    r"\btool use\b",
                    r"\btool orchestration\b",
                ],
                "lane": "applied",
            },
            {
                "id": "mcp",
                "label": "MCP (Model Context Protocol)",
                "patterns": [r"\bmcp\b", r"\bmodel context protocol\b"],
                "lane": "applied",
            },
            {
                "id": "prompt_context_eng",
                "label": "Prompt & Context Engineering",
                "patterns": [
                    r"\bprompt engineering\b",
                    r"\bcontext engineering\b",
                    r"\bprompt optimization\b",
                    r"\btoken[- ]budget\b",
                ],
                "lane": "applied",
            },
            {
                "id": "agent_frameworks",
                "label": "LangGraph / LangChain / Agent Frameworks",
                "patterns": [
                    r"\blanggraph\b",
                    r"\blangchain\b",
                    r"\bllamaindex\b",
                    r"\bautogen\b",
                    r"\bcrewai\b",
                    r"\bsemantic kernel\b",
                    r"\bopenai agents\b",
                    r"\badk\b",
                ],
                "lane": "applied",
            },
            {
                "id": "structured_outputs",
                "label": "Structured Outputs & Schema Validation",
                "patterns": [
                    r"\bstructured outputs?\b",
                    r"\bjson schema\b",
                    r"\bpydantic\b",
                    r"\bdeterministic validation\b",
                ],
                "lane": "applied",
            },
            {
                "id": "agent_memory_state",
                "label": "Agent Memory & State Management",
                "patterns": [
                    r"\bagent memory\b",
                    r"\bepisodic memory\b",
                    r"\bsemantic memory\b",
                    r"\bcontext window\b",
                    r"\bstateful agents?\b",
                    r"\btrajectory\b",
                ],
                "lane": "applied",
            },
            {
                "id": "guardrails_safety",
                "label": "AI Guardrails, Safety & Red-Teaming",
                "patterns": [
                    r"\bguardrails?\b",
                    r"\bai safety\b",
                    r"\bred[- ]team(?:ing)?\b",
                    r"\bprompt injection\b",
                    r"\bjailbreak\b",
                    r"\bsafety gates?\b",
                ],
                "lane": "applied",
            },
            {
                "id": "hitl_workflows",
                "label": "Human-in-the-Loop (HITL) Workflows",
                "patterns": [r"\bhitlname?\b", r"\bhitl\b", r"\bhuman[- ]in[- ]the[- ]loop\b"],
                "lane": "applied",
            },
            {
                "id": "multimodal_ai",
                "label": "Multimodal AI (Vision / Audio / Speech)",
                "patterns": [
                    r"\bmultimodal\b",
                    r"\bmulti[- ]modal\b",
                    r"\bcomputer vision\b",
                    r"\bvision[- ]language\b",
                    r"\bvlm\b",
                    r"\bspeech[- ]to[- ]text\b",
                    r"\bvoice ai\b",
                ],
                "lane": "applied",
            },
        ],
    },
    {
        "id": "evals_observability_reliability",
        "name": "Evals, Observability & Production Reliability",
        "skills": [
            {
                "id": "llm_evals",
                "label": "LLM Evals & Automated Evaluation Harnesses",
                "patterns": [
                    r"\bevals?\b",
                    r"\bevaluation frameworks?\b",
                    r"\bevaluation harness(?:es)?\b",
                    r"\bevaluation pipelines?\b",
                    r"\bautomated eval(?:uation)?\b",
                    r"\bmodel evaluation\b",
                ],
                "lane": "applied",
            },
            {
                "id": "llm_as_judge_benchmarks",
                "label": "LLM-as-a-Judge & Offline/Online Benchmarks",
                "patterns": [
                    r"\bllm[- ]as[- ]a[- ]judge\b",
                    r"\bbenchmark(?:s|ing)?\b",
                    r"\bprecision[- ]recall\b",
                    r"\boffline and online\b",
                ],
                "lane": "applied",
            },
            {
                "id": "hallucination_groundedness",
                "label": "Hallucination Mitigation & Groundedness",
                "patterns": [
                    r"\bhallucination(?:s)?\b",
                    r"\bgroundedness\b",
                    r"\bfaithfulness\b",
                    r"\bfactuality\b",
                ],
                "lane": "applied",
            },
            {
                "id": "observability_tracing",
                "label": "Observability, Tracing & Telemetry (OTel/Grafana/Datadog)",
                "patterns": [
                    r"\bobservability\b",
                    r"\bopentelemetry\b",
                    r"\bgrafana\b",
                    r"\bdatadog\b",
                    r"\bprometheus\b",
                    r"\btelemetry\b",
                    r"\bsession[- ]replay\b",
                ],
                "lane": "core",
            },
            {
                "id": "ai_eval_platforms",
                "label": "AI Eval/Tracing Tools (LangSmith/Arize/Braintrust/W&B)",
                "patterns": [
                    r"\blangsmith\b",
                    r"\barize\b",
                    r"\bphoenix\b",
                    r"\bbraintrust\b",
                    r"\bweights & biases\b",
                    r"\bwandb\b",
                    r"\bpromptfoo\b",
                    r"\bragas\b",
                    r"\btrulens\b",
                ],
                "lane": "applied",
            },
            {
                "id": "experimentation_ab",
                "label": "Experimentation, A/B Testing & Causal Inference",
                "patterns": [
                    r"\ba/b testing\b",
                    r"\ba/b test\b",
                    r"\bexperimentation\b",
                    r"\bbayesian\b",
                    r"\bcuped\b",
                    r"\bstatistical significance\b",
                ],
                "lane": "applied",
            },
            {
                "id": "production_reliability_sla",
                "label": "Production Reliability, SLAs & p95/p99 Latency",
                "patterns": [
                    r"\bslas?\b",
                    r"\bslos?\b",
                    r"\bp9[59]\b",
                    r"\blatency\b",
                    r"\bproduction reliability\b",
                    r"\bon[- ]call\b",
                ],
                "lane": "core",
            },
            {
                "id": "cicd_testing",
                "label": "CI/CD & Automated Testing",
                "patterns": [
                    r"\bci/cd\b",
                    r"\bcontinuous integration\b",
                    r"\bcontinuous deployment\b",
                    r"\bautomated testing\b",
                    r"\bunit tests?\b",
                    r"\bintegration tests?\b",
                    r"\bend[- ]to[- ]end testing\b",
                ],
                "lane": "core",
            },
        ],
    },
    {
        "id": "inference_serving_post_training",
        "name": "Inference, Model Serving & Post-Training",
        "skills": [
            {
                "id": "pytorch",
                "label": "PyTorch",
                "patterns": [r"\bpytorch\b"],
                "lane": "applied",
            },
            {
                "id": "fine_tuning_lora",
                "label": "Fine-Tuning / LoRA / PEFT",
                "patterns": [
                    r"\bfine[- ]tun(?:e|ed|ing)\b",
                    r"\blora\b",
                    r"\bqlora\b",
                    r"\bpeft\b",
                    r"\bsupervised fine[- ]tuning\b",
                    r"\bsft\b",
                ],
                "lane": "post_training",
            },
            {
                "id": "post_training_rlhf",
                "label": "Post-Training / RLHF / DPO / Synthetic Data",
                "patterns": [
                    r"\bpost[- ]training\b",
                    r"\brlhf\b",
                    r"\bdpo\b",
                    r"\bgrpo\b",
                    r"\bsynthetic data\b",
                    r"\breward model(?:s|ing)?\b",
                    r"\breinforcement learning\b",
                ],
                "lane": "post_training",
            },
            {
                "id": "inference_optimization",
                "label": "Model Serving & Inference Optimization",
                "patterns": [
                    r"\binference\b",
                    r"\bmodel serving\b",
                    r"\bthroughput\b",
                    r"\btoken latency\b",
                    r"\bkv cache\b",
                ],
                "lane": "infra",
            },
            {
                "id": "vllm_triton",
                "label": "vLLM / SGLang / Triton / TensorRT-LLM",
                "patterns": [
                    r"\bvllm\b",
                    r"\bsglang\b",
                    r"\btriton\b",
                    r"\btensorrt\b",
                    r"\bllama\.cpp\b",
                    r"\btgi\b",
                ],
                "lane": "infra",
            },
            {
                "id": "gpu_cuda",
                "label": "GPUs / CUDA / Accelerators",
                "patterns": [
                    r"\bcuda\b",
                    r"\bgpus?\b",
                    r"\btpus?\b",
                    r"\bnccl\b",
                    r"\btriton kernels?\b",
                ],
                "lane": "infra",
            },
            {
                "id": "quantization_distillation",
                "label": "Quantization & Distillation",
                "patterns": [
                    r"\bquantization\b",
                    r"\bdistillation\b",
                    r"\bmodel compression\b",
                    r"\bfp8\b",
                    r"\bint8\b",
                ],
                "lane": "infra",
            },
            {
                "id": "model_routing_cost",
                "label": "Model Routing, Prompt Caching & Token Cost Control",
                "patterns": [
                    r"\bmodel routing\b",
                    r"\bintelligent routing\b",
                    r"\bprompt caching\b",
                    r"\bsemantic caching\b",
                    r"\binference spend\b",
                    r"\btoken cost\b",
                    r"\bcost optimization\b",
                ],
                "lane": "applied",
            },
            {
                "id": "redis_caching",
                "label": "Redis / Distributed Caching",
                "patterns": [r"\bredis\b", r"\bcaching\b", r"\bmemcached\b"],
                "lane": "core",
            },
        ],
    },
    {
        "id": "search_retrieval_ml",
        "name": "Search, Retrieval, Ranking & Applied ML",
        "skills": [
            {
                "id": "vector_databases",
                "label": "Vector Databases (pgvector/Pinecone/Qdrant/Milvus/Azure AI Search)",
                "patterns": [
                    r"\bvector databases?\b",
                    r"\bvector stores?\b",
                    r"\bvector search\b",
                    r"\bpgvector\b",
                    r"\bpinecone\b",
                    r"\bqdrant\b",
                    r"\bweaviate\b",
                    r"\bmilvus\b",
                    r"\bchromadb\b",
                    r"\bfaiss\b",
                    r"\bazure ai search\b",
                ],
                "lane": "applied",
            },
            {
                "id": "hybrid_search_engines",
                "label": "Hybrid Search & Search Engines (Elasticsearch/OpenSearch)",
                "patterns": [
                    r"\bhybrid retrieval\b",
                    r"\bhybrid search\b",
                    r"\bhybrid vector\b",
                    r"\belasticsearch\b",
                    r"\bopensearch\b",
                    r"\balgolia\b",
                    r"\bbm25\b",
                ],
                "lane": "applied",
            },
            {
                "id": "embeddings_semantic",
                "label": "Embeddings & Semantic Search",
                "patterns": [
                    r"\bembeddings?\b",
                    r"\bsemantic search\b",
                    r"\bsemantic chunking\b",
                    r"\binformation retrieval\b",
                ],
                "lane": "applied",
            },
            {
                "id": "reranking_cross_encoder",
                "label": "Reranking & Cross-Encoders",
                "patterns": [
                    r"\brerank(?:er|ing)?\b",
                    r"\bcross[- ]encoders?\b",
                    r"\bbi[- ]encoders?\b",
                ],
                "lane": "applied",
            },
            {
                "id": "ltr_boosting",
                "label": "Learning-to-Rank / XGBoost / LightGBM",
                "patterns": [
                    r"\blearning[- ]to[- ]rank\b",
                    r"\blambdamart\b",
                    r"\bxgboost\b",
                    r"\blightgbm\b",
                    r"\bgradient boost(?:ed|ing)\b",
                ],
                "lane": "applied",
            },
            {
                "id": "recsys_personalization",
                "label": "Recommendations & Personalization",
                "patterns": [
                    r"\brecommendation systems?\b",
                    r"\brecsys\b",
                    r"\bpersonalization\b",
                    r"\buplift\b",
                    r"\bcold[- ]start\b",
                ],
                "lane": "applied",
            },
            {
                "id": "classical_ml_dl",
                "label": "Classical ML / Deep Learning (Scikit-Learn / NLP)",
                "patterns": [
                    r"\bscikit[- ]learn\b",
                    r"\bsklearn\b",
                    r"\bdeep learning\b",
                    r"\bnlp\b",
                    r"\bnatural language processing\b",
                    r"\btransformers?\b",
                    r"\bhugging ?face\b",
                ],
                "lane": "applied",
            },
            {
                "id": "feature_engineering",
                "label": "Feature Engineering & Feature Stores",
                "patterns": [
                    r"\bfeature engineering\b",
                    r"\bfeature stores?\b",
                    r"\bfeast\b",
                ],
                "lane": "applied",
            },
        ],
    },
    {
        "id": "cloud_infra_platform",
        "name": "Cloud, Containers & AI Platform Engineering",
        "skills": [
            {
                "id": "aws",
                "label": "AWS",
                "patterns": [r"\baws\b", r"\bamazon web services\b"],
                "lane": "core",
            },
            {
                "id": "gcp",
                "label": "GCP / Google Cloud",
                "patterns": [r"\bgcp\b", r"\bgoogle cloud\b", r"\bvertex ai\b"],
                "lane": "core",
            },
            {
                "id": "azure",
                "label": "Microsoft Azure",
                "patterns": [r"\bazure\b"],
                "lane": "core",
            },
            {
                "id": "kubernetes",
                "label": "Kubernetes (K8s / EKS / GKE)",
                "patterns": [r"\bkubernetes\b", r"\bk8s\b", r"\beks\b", r"\bgke\b", r"\baks\b"],
                "lane": "core",
            },
            {
                "id": "docker_containers",
                "label": "Docker & Containers",
                "patterns": [r"\bdocker\b", r"\bcontainers?\b", r"\bcontaineriz(?:ed|ation)\b"],
                "lane": "core",
            },
            {
                "id": "terraform_iac",
                "label": "Terraform / IaC (CDK / Helm)",
                "patterns": [
                    r"\bterraform\b",
                    r"\binfrastructure[- ]as[- ]code\b",
                    r"\biac\b",
                    r"\baws cdk\b",
                    r"\bhelm\b",
                    r"\bpulumi\b",
                    r"\bbicep\b",
                ],
                "lane": "core",
            },
            {
                "id": "microservices",
                "label": "Microservices Architecture",
                "patterns": [r"\bmicroservices?\b", r"\bservice[- ]oriented\b"],
                "lane": "core",
            },
            {
                "id": "kafka_event_driven",
                "label": "Event-Driven Systems / Kafka / PubSub / Queues",
                "patterns": [
                    r"\bkafka\b",
                    r"\bevent[- ]driven\b",
                    r"\bpub/?sub\b",
                    r"\brabbitmq\b",
                    r"\bsqs\b",
                    r"\bsns\b",
                    r"\bevent hub(?:s)?\b",
                ],
                "lane": "core",
            },
            {
                "id": "databases_postgres",
                "label": "PostgreSQL / NoSQL (DynamoDB / MongoDB)",
                "patterns": [
                    r"\bpostgres(?:ql)?\b",
                    r"\bdynamodb\b",
                    r"\bmongodb\b",
                    r"\bcosmos db\b",
                    r"\bnosql\b",
                ],
                "lane": "core",
            },
            {
                "id": "managed_ai_cloud",
                "label": "Managed AI Platforms (Bedrock / SageMaker / Vertex / Azure OpenAI)",
                "patterns": [
                    r"\bbedrock\b",
                    r"\bsagemaker\b",
                    r"\bvertex ai\b",
                    r"\bazure openai\b",
                    r"\baws lambda\b",
                ],
                "lane": "applied",
            },
            {
                "id": "multi_tenant",
                "label": "Multi-Tenant SaaS Architecture",
                "patterns": [
                    r"\bmulti[- ]tenant\b",
                    r"\btenant isolation\b",
                    r"\bsaas\b",
                ],
                "lane": "core",
            },
        ],
    },
    {
        "id": "data_pipelines",
        "name": "Data Engineering & ML Pipelines",
        "skills": [
            {
                "id": "spark_pyspark",
                "label": "Apache Spark / PySpark",
                "patterns": [r"\bpyspark\b", r"\bapache spark\b", r"\bspark\b"],
                "lane": "data",
            },
            {
                "id": "databricks",
                "label": "Databricks",
                "patterns": [r"\bdatabricks\b"],
                "lane": "data",
            },
            {
                "id": "snowflake",
                "label": "Snowflake",
                "patterns": [r"\bsnowflake\b"],
                "lane": "data",
            },
            {
                "id": "airflow_orchestration",
                "label": "Airflow / Dagster / Prefect / Ray / Workflow Orchestration",
                "patterns": [
                    r"\bairflow\b",
                    r"\bdagster\b",
                    r"\bprefect\b",
                    r"\btemporal\b",
                    r"\bray\b",
                ],
                "lane": "data",
            },
            {
                "id": "streaming_pipelines",
                "label": "Streaming & Real-Time Data Pipelines",
                "patterns": [
                    r"\bstreaming\b",
                    r"\bflink\b",
                    r"\breal[- ]time pipelines?\b",
                    r"\bdata pipelines?\b",
                    r"\betl\b",
                ],
                "lane": "data",
            },
        ],
    },
    {
        "id": "senior_staff_scope",
        "name": "Senior / Staff Scope, Leadership & Governance",
        "skills": [
            {
                "id": "e2e_ownership",
                "label": "0-to-1 & End-to-End Production Ownership",
                "patterns": [
                    r"\b0[- ]to[- ]1\b",
                    r"\bzero[- ]to[- ]one\b",
                    r"\bend[- ]to[- ]end\b",
                    r"\bowned\b",
                    r"\bproductionize\b",
                ],
                "lane": "leadership",
            },
            {
                "id": "design_docs_rfcs",
                "label": "Architecture RFCs & Technical Design Docs",
                "patterns": [
                    r"\bdesign docs?\b",
                    r"\bdesign proposals?\b",
                    r"\brfcs?\b",
                    r"\btechnical direction\b",
                    r"\bdesign reviews?\b",
                ],
                "lane": "leadership",
            },
            {
                "id": "cross_functional_alignment",
                "label": "Cross-Functional / Cross-Org Alignment",
                "patterns": [
                    r"\bcross[- ]functional\b",
                    r"\bcross[- ]org(?:anizational)?\b",
                    r"\bstakeholders?\b",
                    r"\bproduct and engineering\b",
                ],
                "lane": "leadership",
            },
            {
                "id": "mentoring_tech_lead",
                "label": "Mentoring & Raising Engineering Standards",
                "patterns": [
                    r"\bmentor(?:ed|ing)?\b",
                    r"\btechnical leadership\b",
                    r"\bengineering standards\b",
                    r"\bcode reviews?\b",
                ],
                "lane": "leadership",
            },
            {
                "id": "scale_enterprise",
                "label": "High-Scale / Enterprise / Millions of Users or Events",
                "patterns": [
                    r"\benterprise\b",
                    r"\bhigh[- ]scale\b",
                    r"\blarge[- ]scale\b",
                    r"\bmillions of\b",
                    r"\bqps\b",
                    r"\btps\b",
                ],
                "lane": "leadership",
            },
            {
                "id": "business_revenue_impact",
                "label": "Quantified Business / Revenue / ROI Impact",
                "patterns": [
                    r"\$[0-9]+",
                    r"\barr\b",
                    r"\bgmv\b",
                    r"\brevenue\b",
                    r"\bconversion\b",
                    r"\bcustomer impact\b",
                ],
                "lane": "leadership",
            },
            {
                "id": "security_governance_compliance",
                "label": "AI Security, Privacy, Governance & Compliance",
                "patterns": [
                    r"\bsecurity\b",
                    r"\bgovernance\b",
                    r"\bcompliance\b",
                    r"\bprivacy\b",
                    r"\bsoc ?2\b",
                    r"\bhipaa\b",
                    r"\bpii\b",
                    r"\brbac\b",
                ],
                "lane": "leadership",
            },
        ],
    },
]


def compile_taxonomy() -> list[dict]:
    compiled = []
    for pillar in PILLARS:
        skills_out = []
        for s in pillar["skills"]:
            skills_out.append({
                **s,
                "pillar": pillar["id"],
                "pillar_name": pillar["name"],
                "_regexes": [re.compile(pat, re.I) for pat in s["patterns"]],
            })
        compiled.append({**pillar, "skills": skills_out})
    return compiled


def match_skills(text: str, compiled_pillars: list[dict]) -> set[str]:
    matched = set()
    for pillar in compiled_pillars:
        for sk in pillar["skills"]:
            if any(rx.search(text) for rx in sk["_regexes"]):
                matched.add(sk["id"])
    return matched


def is_frontier(company: str) -> bool:
    cl = company.lower()
    return any(fc in cl for fc in FRONTIER_COMPANIES)


def extract_years_req(text: str) -> int | None:
    hits = [int(m.group(1)) for m in re.finditer(r"\b(\d{1,2})\+?\s*(?:years?|yrs?)\b", text, re.I)]
    valid = [h for h in hits if 1 <= h <= 20]
    return max(valid) if valid else None


def main() -> int:
    parser = argparse.ArgumentParser(description="Build AI Engineer taxonomy and rubric from corpus.")
    parser.add_argument(
        "--corpus",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "corpus" / "ai_engineer_jds.jsonl",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "corpus",
    )
    args = parser.parse_args()

    jds = []
    with args.corpus.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                jds.append(json.loads(line))

    compiled = compile_taxonomy()
    all_skills = [sk for p in compiled for sk in p["skills"]]

    slices = {
        "tier1_staff_senior_ai": [j for j in jds if j["tier"] == "tier1_staff_senior_ai"],
        "tier1_agentic_applied": [
            j for j in jds
            if j["tier"] == "tier1_staff_senior_ai"
            and ("agentic_llm" in j.get("tracks", []) or "search_ranking_recsys" in j.get("tracks", []))
        ],
        "frontier_top_tier": [j for j in jds if is_frontier(j.get("company", ""))],
        "all_corpus": jds,
    }

    jd_matches = {}
    for j in jds:
        full_text = f"{j.get('title', '')}\n{j.get('description', '')}"
        jd_matches[j["id"]] = match_skills(full_text, compiled)

    skill_stats = {}
    for sk in all_skills:
        sid = sk["id"]
        entry = {
            "id": sid,
            "label": sk["label"],
            "pillar": sk["pillar"],
            "pillar_name": sk["pillar_name"],
            "lane": sk["lane"],
            "patterns": sk["patterns"],
            "slices": {},
        }
        for sname, s_jds in slices.items():
            cnt = sum(1 for j in s_jds if sid in jd_matches[j["id"]])
            pct = round((cnt / len(s_jds)) * 100, 1) if s_jds else 0.0
            entry["slices"][sname] = {"count": cnt, "pct": pct}
        # Weight is derived from tier1_staff_senior_ai prevalence (smoothed)
        t1_pct = entry["slices"]["tier1_staff_senior_ai"]["pct"]
        entry["weight"] = round(max(1.0, t1_pct), 2)
        skill_stats[sid] = entry

    # Experience years distribution in Tier 1
    years_dist = Counter()
    for j in slices["tier1_staff_senior_ai"]:
        y = extract_years_req(j.get("description", ""))
        if y is not None:
            if y >= 10:
                years_dist["10+ yrs"] += 1
            elif y >= 8:
                years_dist["8-9 yrs"] += 1
            elif y >= 5:
                years_dist["5-7 yrs"] += 1
            else:
                years_dist["<5 yrs"] += 1

    # Track breakdown
    track_counts = Counter(t for j in slices["tier1_staff_senior_ai"] for t in j.get("tracks", []))

    rubric = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "slice_counts": {k: len(v) for k, v in slices.items()},
        "tier1_experience_years_distribution": dict(years_dist),
        "tier1_track_counts": dict(track_counts.most_common()),
        "pillars": [
            {
                "id": p["id"],
                "name": p["name"],
                "skill_ids": [sk["id"] for sk in p["skills"]],
            }
            for p in compiled
        ],
        "skills": skill_stats,
    }

    rubric_path = args.out_dir / "ai_engineer_rubric.json"
    rubric_path.write_text(json.dumps(rubric, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    # Build concise CORPUS_INSIGHTS.md
    lines = [
        "# Staff & Senior AI Engineer Corpus Insights (2026–2027)",
        "",
        f"Derived from **{len(jds)} unique AI Engineer JDs** extracted read-only from CareerOS:",
        f"- **Tier 1 (Staff / Senior / Principal / Lead AI & ML Engineers):** {len(slices['tier1_staff_senior_ai'])} JDs",
        f"- **Tier 1 Applied / Agentic AI Track:** {len(slices['tier1_agentic_applied'])} JDs",
        f"- **Frontier & Big Tech (Anthropic, OpenAI, Google, Meta, Amazon, Microsoft, NVIDIA, Databricks, Snowflake, Scale, DeepMind, xAI):** {len(slices['frontier_top_tier'])} JDs",
        f"- **Tier 2 (Unleveled AI / MTS):** {sum(1 for j in jds if j['tier']=='tier2_unleveled_ai_mts')} JDs | **Tier 3 (Staff/Sr SWE w/ >=3 GenAI terms):** {sum(1 for j in jds if j['tier']=='tier3_senior_swe_genai')} JDs",
        "",
        "## Top 35 Most-Demanded Skills Across Tier 1 Staff/Senior AI Engineers",
        "",
        f"| Rank | Skill / Signal | Pillar | Tier 1 ({len(slices['tier1_staff_senior_ai'])}) | Applied/Agentic ({len(slices['tier1_agentic_applied'])}) | Frontier/BigTech ({len(slices['frontier_top_tier'])}) | Lane |",
        "|---:|---|---|---:|---:|---:|---|",
    ]
    ranked = sorted(
        skill_stats.values(),
        key=lambda x: (-x["slices"]["tier1_staff_senior_ai"]["pct"], -x["slices"]["tier1_agentic_applied"]["pct"]),
    )
    for idx, sk in enumerate(ranked[:35], 1):
        t1 = sk["slices"]["tier1_staff_senior_ai"]
        ap = sk["slices"]["tier1_agentic_applied"]
        fr = sk["slices"]["frontier_top_tier"]
        lines.append(
            f"| {idx} | {sk['label']} | {sk['pillar_name']} | {t1['pct']}% ({t1['count']}) | {ap['pct']}% ({ap['count']}) | {fr['pct']}% ({fr['count']}) | `{sk['lane']}` |"
        )

    lines.extend(["", "## Breakdown by Pillar (Tier 1 Staff/Senior AI)", ""])
    for p in compiled:
        lines.append(f"### {p['name']}")
        lines.append("| Skill | Tier 1 % | Applied/Agentic % | Frontier/BigTech % | Lane |")
        lines.append("|---|---:|---:|---:|---|")
        psk = sorted(
            [skill_stats[s["id"]] for s in p["skills"]],
            key=lambda x: -x["slices"]["tier1_staff_senior_ai"]["pct"],
        )
        for sk in psk:
            t1 = sk["slices"]["tier1_staff_senior_ai"]["pct"]
            ap = sk["slices"]["tier1_agentic_applied"]["pct"]
            fr = sk["slices"]["frontier_top_tier"]["pct"]
            lines.append(f"| {sk['label']} | {t1}% | {ap}% | {fr}% | `{sk['lane']}` |")
        lines.append("")

    insights_path = args.out_dir / "CORPUS_INSIGHTS.md"
    insights_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"Wrote rubric ({len(skill_stats)} skills across {len(compiled)} pillars) -> {rubric_path}")
    print(f"Wrote insights -> {insights_path}")
    print("\nTop 15 Tier 1 skills:")
    for idx, sk in enumerate(ranked[:15], 1):
        t1 = sk["slices"]["tier1_staff_senior_ai"]
        print(f"  {idx:2d}. {sk['label']:<55} {t1['pct']:5.1f}% ({t1['count']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
