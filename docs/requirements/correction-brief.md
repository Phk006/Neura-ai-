# NEURA AI — DEVELOPMENT CORRECTION AND IMPLEMENTATION

The current application is displaying a basic project status/landing page.

This is not the intended final product.

The current implementation appears to be an initial development scaffold. I want you to continue from the existing codebase and transform it into the actual NEURA AI autonomous personal assistant.

IMPORTANT:
Do not recreate the project.
Do not delete existing working components.
Do not replace the existing Supabase database.
Do not unnecessarily change the architecture.
Do not regenerate the entire application.
Preserve all working functionality.

## 1. First inspect the existing application

Inspect:

- Existing Next.js structure.
- Existing frontend components.
- Existing API routes.
- Supabase configuration.
- Database tables and migrations.
- Authentication implementation.
- Environment variables.
- Existing integration services.

Identify what is genuinely implemented and what is only represented by placeholder UI.

Do not assume that a displayed status means a feature has been tested.

## 2. Replace the basic landing page with the actual NEURA AI dashboard

Build a premium, futuristic AI assistant interface.

Branding:
NEURA AI

Tagline:
Your Intelligence. Your Tools. Your Command.

Visual direction:
- Deep black background.
- Electric blue and cyan accents.
- Premium glassmorphism.
- Modern typography.
- Minimal, smooth animations.
- Responsive desktop and mobile layouts.

Create a functional application layout with:

LEFT SIDEBAR:
1. Overview
2. AI Assistant
3. Voice Control
4. Automations
5. Connected Apps
6. Memory
7. Activity History
8. Settings

MAIN CONTENT:
- Personalised greeting.
- AI command interface.
- Conversation history.
- Text input.
- Voice activation button.
- File attachment.
- Recent activities.
- Active task monitoring.

## 3. Implement actual AI functionality

Connect the configured LLM provider.

Implement:
- Real AI conversations.
- Streaming responses.
- Conversation persistence.
- Error handling.
- Context management.
- Tool calling.
- Structured execution plans.

Do not use hardcoded responses or simulated AI functionality.

## 4. Implement authentication

Use the existing Supabase project.

Implement:
- Sign up.
- Sign in.
- Sign out.
- Session management.
- Protected dashboard routes.
- Password recovery.

Ensure proper Row Level Security.

## 5. Implement the tool execution engine

Create a central tool registry.

Each tool must have:
- Name.
- Description.
- Input schema.
- Permission requirements.
- Execution handler.
- Timeout.
- Error handling.
- Result verification.

Implement a bounded multi-step execution engine.

Sensitive actions must require explicit user approval.

## 6. Implement integrations

Continue the existing integration architecture.

Prioritise:
1. Gmail.
2. Google Calendar.
3. Notion.
4. GitHub.

Use real OAuth/API authentication.

Never show a connected status unless the connection has actually been verified.

## 7. Implement memory

Use Supabase to persist:
- Conversations.
- User preferences.
- Explicitly saved memories.
- Task history.

Allow users to inspect and control their stored memories.

## 8. Implement voice interaction

Use browser-native speech recognition and speech synthesis initially.

Implement:
- Microphone permission.
- Speech-to-text.
- AI command processing.
- Text-to-speech.
- Listening indicators.
- Processing indicators.
- Speaking indicators.
- Error handling.

Do not implement fake voice controls.

## 9. Performance and security

Prioritise:
- Fast page rendering.
- Efficient database queries.
- Streaming AI responses.
- Lazy loading.
- Responsive UI.
- Secure server-side API calls.
- RLS.
- Token protection.
- Rate limiting.
- Proper error handling.

## 10. Development order

Implement in this exact order:

PHASE 1: Actual dashboard and application layout.

PHASE 2: Supabase authentication.

PHASE 3: Functional AI chat.

PHASE 4: Tool registry and execution engine.

PHASE 5: Persistent memory.

PHASE 6: Gmail and Google Calendar.

PHASE 7: Notion and GitHub.

PHASE 8: Voice assistant.

PHASE 9: Testing and deployment.

Complete each phase before expanding into unrelated features.

## 11. Credit efficiency

The total Manus development budget is 10,000 credits.

Avoid:
- Rebuilding existing components.
- Repeated research.
- Unnecessary dependencies.
- Unnecessary redesigns.
- Duplicate database tables.
- Repeated deployment attempts.

Prioritise a working MVP.

Before starting expensive additional work, provide a concise implementation plan and identify any missing credentials.

## FINAL REQUIREMENT

I do not want a project status webpage as the primary application.

I want a real, interactive NEURA AI application with a working dashboard, AI conversation interface, authentication, persistent memory, tool execution and connected application integrations.

Continue from the existing codebase.

Implement actual functionality, test it and clearly report what works.