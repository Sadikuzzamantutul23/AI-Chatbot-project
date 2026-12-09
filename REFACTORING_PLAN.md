# Refactoring Plan

## 1. Current project architecture

The repository contains a Vite/React frontend and a FastAPI backend. The frontend keeps app-level state in `frontend/src/App.jsx`, visual components under `frontend/src/components`, and Axios setup in `frontend/src/lib/api.js`. Admin and chat feature code has already been organized into feature folders. The backend registers authentication, conversation, message, and admin routers from `backend/app/main.py`; SQLAlchemy models, Pydantic schemas, and the Gemini service are in separate packages.

The codebase is partway through a modularization. The frontend still has API calls in UI/hooks rather than dedicated feature services, and the admin router remains a single module. The backend message endpoints have now been separated by responsibility while keeping the original route paths and handlers.

## 2. Updated folder structure

```text
frontend/src/
  App.jsx
  main.jsx
  index.css
  components/
    AuthScreen.jsx
    ChatInput.jsx
    ChatMessages.jsx
    Navbar.jsx
    Sidebar.jsx
    WelcomeScreen.jsx
  features/
    admin/
      AdminDashboard.jsx
      adminComponents.jsx
      adminStyles.js
      pages/
        ActivityPage.jsx
        ConversationsPage.jsx
        OverviewPage.jsx
        SettingsPage.jsx
        UsagePage.jsx
        UsersPage.jsx
    chat/
      components/
        AccountMenu.jsx
        CodeBlock.jsx
        ConversationItem.jsx
        ConversationList.jsx
        MessageList.jsx
        messageIcons.js
      hooks/
        useConversationActions.js
        useEditMessage.js
        useMessageActions.js
        useMessageStandardActions.js
        useMessageStreamActions.js
        useRetryMessage.js
        useSendMessage.js
      utils/
        groupConversations.js
  lib/api.js
  utils/
    apiError.js
    exportChat.js

backend/app/
  main.py
  database.py
  dependencies.py
  api/routes/
    auth.py
    conversations.py
    messages.py                 # Router aggregator
    messages_common.py          # Shared message/AI stream helpers
    messages_crud.py            # Message list, delete, regenerate
    messages_editing.py         # Existing non-stream edit endpoint
    messages_retry.py           # Existing second retry handler
    messages_streaming.py       # Stream creation and existing first retry handler
    admin.py
  core/
    config.py
    security.py
  models/
    admin_activity.py
    ai_request.py
    conversation.py
    message.py
    user.py
  schemas/
    admin.py
    auth.py
    conversation.py
    message.py
  services/
    ai_service.py
```

## 3. Old file to new file mapping

| Existing responsibility/file | Current module(s) | Refactoring status |
| --- | --- | --- |
| `backend/app/api/routes/messages.py` endpoint bodies | `messages_crud.py`, `messages_streaming.py`, `messages_editing.py`, `messages_retry.py`; shared helpers in `messages_common.py` | Completed in this pass; `messages.py` now aggregates routers |
| Message handlers formerly in `useMessageActions.js` | `useSendMessage.js`, `useEditMessage.js`, `useRetryMessage.js`, `useMessageStandardActions.js` | Completed; function bodies were moved without changing their statements |
| Message action composition | `useMessageActions.js`, `useMessageStreamActions.js` | Completed |
| Sidebar contents previously in `components/Sidebar.jsx` | `features/chat/components/AccountMenu.jsx`, `ConversationItem.jsx`, `ConversationList.jsx`; grouping in `features/chat/utils/groupConversations.js` | Already present before this pass |
| Chat message list previously in `components/ChatMessages.jsx` | `features/chat/components/MessageList.jsx`, `CodeBlock.jsx`, `messageIcons.js` | Already present before this pass |
| Admin dashboard previously in `components/AdminDashboard.jsx` | `features/admin/AdminDashboard.jsx`, `features/admin/pages/*`, `adminComponents.jsx`, `adminStyles.js` | Already present before this pass |

## 4. Responsibilities of new files

- `messages.py` imports and combines the message subrouters so `main.py` and the public API registration continue to use the same router import.
- `messages_common.py` contains message ownership lookup, AI request audit recording, SSE formatting, and the shared async Gemini streaming/persistence routine.
- `messages_crud.py` contains message history, message deletion, and synchronous response regeneration endpoints.
- `messages_streaming.py` contains the original message stream endpoint and the first retry endpoint.
- `messages_editing.py` contains the original non-streaming edit endpoint.
- `messages_retry.py` contains the second retry endpoint already present in the original router.
- `useSendMessage.js`, `useEditMessage.js`, and `useRetryMessage.js` own their corresponding frontend message handlers.
- `useMessageStandardActions.js` owns message deletion and response regeneration.
- `useMessageStreamActions.js` composes send/edit/retry handlers; `useMessageActions.js` composes all message operations and shared refresh/stop behavior.

## 5. Completed refactoring steps

1. Created a Git checkpoint before this pass: commit `ec64335` (`chore: checkpoint before modular refactor`). It includes the complete pre-refactor working tree, including pre-existing modifications.
2. Split the 813-line backend message router into shared helpers and responsibility-specific routers. The route aggregator preserves the existing import used by `main.py`.
3. Split the 614-line frontend message action hook into send, edit, retry, delete/regenerate, and composition modules. The moved send/edit/retry handler bodies were compared with the checkpoint and preserve their statements; only module wrapping/indentation changed.
4. Removed an unused `apiError` import from `App.jsx`.
5. No database schemas, auth logic, response models, endpoint paths, payloads, or UI classes/layouts were changed in this pass.

## 6. Pending refactoring steps

- Add feature API service modules and move frontend Axios/fetch calls out of components and hooks without changing request paths, payloads, headers, or response handling.
- Reduce `App.jsx` by extracting app authentication/session and conversation-loading responsibilities into focused hooks.
- Split the 380-line backend `admin.py` router into profile, dashboard/analytics, user, conversation, usage, and activity routers, preserving route registration and dependencies.
- Review whether `conversations.py` needs a separate service layer; it is currently moderate in size.
- Add durable automated tests for the existing API contracts and frontend message actions. The repository currently has no discovered backend or frontend test files.
- Exercise the app through a browser against the configured local services and test with the real Gemini integration when an explicitly safe test account/environment is available.

## 7. Modified, created, and deleted files

### Modified in this refactoring pass

- `backend/app/api/routes/messages.py`
- `frontend/src/App.jsx`
- `frontend/src/features/chat/hooks/useMessageActions.js`

### Created in this refactoring pass

- `backend/app/api/routes/messages_common.py`
- `backend/app/api/routes/messages_crud.py`
- `backend/app/api/routes/messages_editing.py`
- `backend/app/api/routes/messages_retry.py`
- `backend/app/api/routes/messages_streaming.py`
- `frontend/src/features/chat/hooks/useEditMessage.js`
- `frontend/src/features/chat/hooks/useMessageStandardActions.js`
- `frontend/src/features/chat/hooks/useMessageStreamActions.js`
- `frontend/src/features/chat/hooks/useRetryMessage.js`
- `frontend/src/features/chat/hooks/useSendMessage.js`

### Deleted in this refactoring pass

- None.

Earlier structural work is included in the checkpoint and is mapped in section 3.

## 8. Build and test results

- Frontend lint: `npm run lint` — passed with no warnings.
- Frontend production build: `RAYON_NUM_THREADS=1 npm run build` — passed. Without the worker limit, Rolldown intermittently failed to allocate memory. Build still reports the pre-existing large JavaScript chunk warning (main chunk approximately 794 kB before gzip).
- Backend syntax: `backend/venv/Scripts/python.exe -m compileall -q app` — passed.
- API route verification: generated OpenAPI contains the same 29 method/path operations as before the router split. It still emits one duplicate operation ID warning for the pre-existing duplicate retry endpoint.
- Backend smoke test: passed against a temporary in-memory SQLite database with mocked Gemini generation. Registration, login/JWT profile, conversation create/list/rename/delete, message stream and history, edit-stream, regenerate, retry, and message deletion were exercised.
- The smoke test did not connect to the configured MySQL database or call Google Gemini. No browser-based runtime verification was performed.

## 9. Known bugs and unresolved issues

- The original message router defines `POST /api/conversations/{conversation_id}/messages/{message_id}/retry` twice. FastAPI warns about the duplicate operation ID and OpenAPI exposes one definition. The first registered handler removes later messages before retrying; the second rejects retry when newer messages exist. The first handler remains the one reached by normal route dispatch. Both handlers were preserved to avoid silently selecting a behavior during a structural-only pass.
- The second retry handler calls `get_user_conversation` with arguments in an order inconsistent with the helper signature. It is currently shadowed by the first matching retry route, but would fail if made reachable as-is.
- Existing frontend bundle size warning remains unresolved.

## 10. Risks or incomplete work

- The duplicated retry route is an existing behavior ambiguity and is the main backend risk. Choosing which behavior is authoritative would change the effective contract and needs a separate fix decision.
- Integration verification used an isolated database and mocked AI output, so MySQL configuration, real Gemini availability/usage metadata, CORS in a browser, and provider failures have not been verified here.
- This pass is structural, not a full decomposition of every medium-sized file; the pending steps above remain open.

## 11. Exact next step

Resolve the duplicate retry-route contract first: decide whether retry should discard later messages or reject when later messages exist. Then update the single authoritative handler in a separate behavior-changing change and add a regression test for the chosen contract before continuing the admin-router split.
