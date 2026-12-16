import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import CloudSync from './CloudSync'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /><CloudSync /></React.StrictMode>,
)
