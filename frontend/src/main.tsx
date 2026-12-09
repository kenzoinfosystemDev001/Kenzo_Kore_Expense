import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AppProvider } from './AppContext'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { FeedbackProvider } from './components/ui'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AppProvider>
        <FeedbackProvider>
          <App />
        </FeedbackProvider>
      </AppProvider>
    </ErrorBoundary>
  </StrictMode>,
)
