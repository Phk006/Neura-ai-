<!-- Animated header -->
<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:111827,50:312e81,100:0891b2&height=190&section=header&text=NEURA%20AI&fontSize=58&fontColor=ffffff&animation=fadeIn&fontAlignY=36&desc=Your%20Intelligence.%20Your%20Tools.%20Your%20Command.&descSize=16&descAlignY=58" width="100%" alt="NEURA AI animated banner" />

<a href="https://neuraai-ae5jd5nu.manus.space/">
  <img src="https://readme-typing-svg.demolab.com?font=Inter&weight=600&size=20&duration=2800&pause=900&color=0891B2&center=true&vCenter=true&width=650&lines=Think+smarter.+Work+faster.;One+assistant.+Connected+workflows.;From+natural+language+to+meaningful+action." alt="NEURA AI animated tagline" />
</a>

<p>
  <a href="https://neuraai-ae5jd5nu.manus.space/"><strong>🌐 Explore the live app</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Phk006/Neura-ai-"><strong>💻 View source</strong></a>
</p>

[![CI](https://github.com/Phk006/Neura-ai-/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Phk006/Neura-ai-/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev/)

</div>

---

## ✨ What is NEURA AI?

**NEURA AI** is an intelligent personal assistant built to help bring your digital work into one place. Instead of stopping at simple chat responses, it is designed to understand natural-language requests, plan multi-step tasks, work with connected services and verify outcomes.

Sensitive actions are gated behind user approval, keeping people in control.

## 🚀 Explore the experience

| Intelligent workspace | What it offers |
| --- | --- |
| **AI Assistant** | Streaming conversations, structured plans and tool calling |
| **Voice Control** | Browser-native speech recognition and text-to-speech |
| **Automations** | A workspace for managing automation workflows |
| **Connected Apps** | Provider connections for supported third-party services |
| **Memory** | User-managed memory and document uploads |
| **Activity History** | Task details and an auditable activity trail |

## 🧩 Current implementation

| Capability | Status |
| --- | --- |
| Dashboard and core workspace screens | Implemented |
| Supabase authentication and protected routes | Implemented |
| Streaming AI chat with persisted conversations | Implemented and tested end to end |
| Tool registry, permissions and verification | Implemented |
| Approval flow for sensitive actions | Implemented; rejection path tested |
| User-controlled memory and document uploads | Implemented |
| Browser-native voice experience | Implemented; browser support may vary |
| Notion, GitHub and Vercel connections | Implemented; requires user credentials |
| Gmail and Google Calendar OAuth | Implemented; requires Google OAuth credentials |
| Scheduled automations | Not implemented yet |

> Integration status is only shown as connected after provider credentials have been verified.

## 🛠️ Technology

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS 4, shadcn/ui
- **Backend:** Express and tRPC
- **Authentication & workspace data:** Supabase Auth and PostgreSQL with Row Level Security
- **Platform user record:** Drizzle ORM with MySQL
- **AI runtime:** Server-side OpenAI-compatible model endpoint provided by the Manus runtime

The project currently runs as a React + Vite application with an Express + tRPC backend. It is not a Next.js application, and Manus currently provides hosting and runtime services.

## ⚡ Run locally

```bash
# Install dependencies
pnpm install

# Create your local environment file
cp .env.example .env

# Add the required environment values, then start the app
pnpm dev
```

Useful checks:

```bash
pnpm check
pnpm test
pnpm build
```

Apply the SQL files in `supabase/migrations/` to your Supabase project in order. See the setup guide for environment variables and provider configuration.

## 📚 Documentation

| Guide | Description |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | System design, request flow and data model |
| [Repository guide](docs/REPOSITORY_GUIDE.md) | Codebase structure and development workflow |
| [Setup & deployment](docs/SETUP.md) | Environment setup and integrations |
| [Security](docs/SECURITY.md) | Security controls and reporting |
| [Status & roadmap](docs/STATUS.md) | Verified behaviour and known limitations |
| [Contributing](CONTRIBUTING.md) | How to contribute |
| [Changelog](CHANGELOG.md) | Notable project updates |

## 🤝 Contributing

Ideas, bug reports and improvements are welcome. Please read the [contribution guide](CONTRIBUTING.md) before opening an issue or pull request. For security concerns, follow the instructions in [SECURITY.md](SECURITY.md).

---

<div align="center">

**Built with curiosity, iteration and a belief that AI should help people get things done.**

<a href="https://neuraai-ae5jd5nu.manus.space/">🌐 Live application</a>
&nbsp;·&nbsp;
<a href="https://github.com/Phk006/Neura-ai-">⭐ Star the repository</a>

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0891b2,50:312e81,100:111827&height=100&section=footer" width="100%" alt="Decorative animated footer" />

</div>
