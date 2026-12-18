# TaskBoard

A Kanban task manager built with HTML, CSS, JavaScript, Express and PostgreSQL (Neon).

## Setup

1. Install Node.js 20 or 22.
2. Run `npm install`
3. Copy `.env.example` to `.env` and set `DATABASE_URL` and `JWT_SECRET`
4. Run `npm start` and open http://localhost:3000

## Sample logins

1. rc@example.com with password `password123` (board owner)
2. jl@example.com with password `password123` (member)

## API

1. Auth: POST `/api/auth/register`, `/api/auth/login`
2. Boards: GET and POST `/api/boards`; GET, PUT, DELETE `/api/boards/:id`
3. Members: POST `/api/boards/:id/members`; DELETE `/api/boards/:id/members/:userId`
4. Columns: POST `/api/boards/:id/columns`; PUT, DELETE `/api/columns/:id`
5. Tasks: POST `/api/columns/:id/tasks`; GET, PUT, DELETE `/api/tasks/:id`; PATCH `/api/tasks/:id/move`
6. Search: GET `/api/boards/:id/tasks?q=&priority=&assignee=`
7. Comments: POST `/api/tasks/:id/comments`; DELETE `/api/comments/:id`

## Task ordering

Positions are whole numbers starting at 0. A move renumbers the source and target columns inside one transaction, so there are never gaps or duplicates.

## Column deletion

A column that still has tasks cannot be deleted. This prevents losing work by accident.

## ER diagram

```mermaid
erDiagram
  users ||..o{ boards : owns
  boards ||..o{ board_members : has
  users ||..o{ board_members : joins
  boards ||..o{ columns : contains
  columns ||..o{ tasks : holds
  tasks ||..o{ comments : has
  users ||..o{ comments : writes
```

## Deploy on Vercel

Add `DATABASE_URL` and `JWT_SECRET` as environment variables, then redeploy.
