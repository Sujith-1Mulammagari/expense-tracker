import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { registerUser } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import PasswordInput from '../components/PasswordInput.jsx';

export default function RegisterPage() {
  const { isAuthenticated, setSession } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/expenses" replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await registerUser(email.trim(), password);
      setSession(data.token, data.email);
      navigate('/expenses', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to create account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="register-heading">
        <div className="auth-header">
          <div className="brand-mark brand-mark-lg" aria-hidden="true">$</div>
          <h1 id="register-heading">Create account</h1>
          <p className="subtitle">Start logging and filtering your expenses.</p>
        </div>

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form className="form" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="register-email">Email address</label>
            <span id="register-email-hint" className="hint">Format: you@example.com</span>
            <input
              id="register-email"
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              spellCheck="false"
              required
              aria-invalid="false"
              aria-describedby="register-email-hint"
              data-error="register-email-error"
              enterKeyHint="next"
              placeholder="you@example.com"
            />
            <div id="register-email-error" className="error-msg">
              <span role="img" aria-label="Error">!</span> Enter an email address in the format you@example.com.
            </div>
          </div>

          <div className="field">
            <label htmlFor="register-password">Password</label>
            <span id="register-password-hint" className="hint">At least 8 characters.</span>
            <PasswordInput
              id="register-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              ariaDescribedBy="register-password-hint"
              dataError="register-password-error"
            />
            <div id="register-password-error" className="error-msg">
              <span role="img" aria-label="Error">!</span> Password must be at least 8 characters long.
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="auth-footer">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </section>
    </main>
  );
}
