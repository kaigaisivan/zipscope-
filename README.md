# ZipScope

Interactive project `.zip` archive analyzer, AI architecture reviewer, and automated patch generator built with React, Vite, Express, and the Gemini API.

## Deploy to Render

1. Push this repository to GitHub (make sure `.env` and `public/assets/aistudio/` are excluded).
2. In the [Render Dashboard](https://dashboard.render.com/), choose **New + -> Blueprint** (to use `render.yaml`) or **New + -> Web Service** with:
   - **Runtime**: `Node`
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `npx tsx server.ts`
   - **Health Check Path**: `/api/health`
3. Add the environment variable `GEMINI_API_KEY` in Render's **Environment** tab and deploy.
