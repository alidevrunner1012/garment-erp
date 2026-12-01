import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/jetbrains-mono';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import SalesCartProvider from './context/SalesCartContext.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter>
      <AuthProvider>
        <SalesCartProvider>
          <App />
        </SalesCartProvider>
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3500,
            className: 'hot-toast-custom',
            success: {
              iconTheme: { primary: '#10b981', secondary: '#131620' },
            },
            error: {
              iconTheme: { primary: '#f43f5e', secondary: '#131620' },
            },
          }}
        />
      </AuthProvider>
    </HashRouter>
  </React.StrictMode>
);
