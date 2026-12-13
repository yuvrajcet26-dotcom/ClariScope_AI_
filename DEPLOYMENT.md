# ClariScope AI — Deployment & Configuration Guide

## 1. Local Development
```bash
# 1. Install Node dependencies
npm install

# 2. Train & evaluate Python ML pipeline (RNN, GRU, Bidirectional LSTM, Autoencoder)
python ml-service/train_and_evaluate.py

# 3. Run Python ML & CV FastAPI service (port 8000)
python -m uvicorn ml-service.main:app --port 8000

# 4. Run Backend API (port 4000) + Vite Web/PWA Frontend (port 5173)
npm run dev
```

## 2. Official Email System (`patilwork4@gmail.com`)
Configure Gmail API OAuth 2.0 in backend environment variables (never expose in frontend):
- `ORG_EMAIL_SENDER=patilwork4@gmail.com`
- `ORG_EMAIL_SENDER_NAME=ClariScope AI`
- `GOOGLE_CLIENT_ID=...`
- `GOOGLE_CLIENT_SECRET=...`
- `GMAIL_OAUTH_REFRESH_TOKEN=...` (authorized by the `patilwork4@gmail.com` account owner)

## 3. Website & Serverless Deployment (Vercel + GitHub)
1. Push repository to GitHub (`SharvariAB/briefready` or your ClariScope AI repo).
2. Connect repository in Vercel (`npm run build` → `dist/`).
3. Set backend & API keys in Vercel / Cloud Run secret manager (see `.env.example`).

## 4. Specialized Backend & ML Deployment (Google Cloud Run + Firebase)
- Deploy `server/` and `ml-service/` as Cloud Run services so long-running ML/CV inference and persistent database connections are not constrained by short-lived serverless limits.
- Set `ML_SERVICE_URL` on the backend to your Cloud Run ML service URL.
- Connect `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, and `GCS_BUCKET_NAME` for managed Firestore & Google Cloud Storage.

## 5. Native Android & iOS Mobile Builds (Expo EAS)
```bash
cd mobile
npm install
npx eas build --platform android --profile production
npx eas build --platform ios --profile production
```
Set `EXPO_PUBLIC_API_URL` in EAS secrets to your deployed HTTPS backend API URL.
