import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Register Google Maps Platform Case A (Demo Key) global auth/quota failure tap
declare global {
  interface Window {
    gm_authFailure?: () => void;
    __gmpQuotaExceeded?: boolean;
  }
}

const triggerGmpQuotaBanner = () => {
  window.__gmpQuotaExceeded = true;
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

window.gm_authFailure = () => {
  triggerGmpQuotaBanner();
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  if (
    args.some(
      (a) =>
        typeof a === 'string' &&
        (a.includes('OverQuotaMapError') ||
          a.includes('QuotaExceededError') ||
          a.includes('RefererNotAllowedMapError') ||
          a.includes('ApiNotActivatedMapError'))
    )
  ) {
    triggerGmpQuotaBanner();
  }
  origConsoleError.apply(console, args);
};

createRoot(document.getElementById('root')!).render(<App />);
