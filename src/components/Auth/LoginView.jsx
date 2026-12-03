import React, { useState, useEffect } from 'react';
import { useAuth, USER_CREDENTIALS } from '../../context/AuthContext';
import { clearUrlRouteState } from '../../utils/navigation';
import './LoginView.css';
import { 
  Factory, 
  ShieldCheck, 
  ShoppingBag, 
  Eye as EyeIcon, 
  Lock, 
  ArrowRight, 
  ArrowLeft,
  AlertCircle,
  EyeOff,
  Sun,
  Moon,
  Sparkles,
  Layers,
  CheckCircle2,
  Zap
} from 'lucide-react';

export const LoginView = ({ theme, toggleTheme }) => {
  const { login, USERS } = useAuth();
  
  // State for selected role workflow
  const [selectedRole, setSelectedRole] = useState(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [loading, setLoading] = useState(false);

  // Ensure URL remains clean without stale hashes or queries on the login/role-selection screen
  useEffect(() => {
    clearUrlRouteState();
    const handlePopState = () => {
      clearUrlRouteState();
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handlePopState);
    };
  }, []);

  // When user clicks "Sign In" on a role card, prompt for password authentication
  const handleSelectRole = (cred) => {
    setSelectedRole(cred);
    setPassword('');
    setErrorMessage('');
    setShowPassword(false);
  };

  // Back to role selection
  const handleBackToRoles = () => {
    setSelectedRole(null);
    setPassword('');
    setErrorMessage('');
  };

  // Submit password for the chosen role
  const handleSubmitPassword = async (e) => {
    e?.preventDefault();
    if (!selectedRole) return;
    
    setErrorMessage('');
    setLoading(true);

    const result = await login(selectedRole.emails[0], password);
    if (!result.success) {
      setErrorMessage(result.message || result.error || 'Authentication failed. Please try again.');
      setLoading(false);
    }
  };

  const getRoleIcon = (role, size = 20) => {
    switch (role) {
      case 'Admin':
        return <ShieldCheck size={size} color="var(--accent-text, #F5B95C)" />;
      case 'Purchase':
      case 'Manager':
        return <ShoppingBag size={size} color="var(--cta-text, #F5B95C)" />;
      case 'Sales':
      case 'Worker':
      default:
        return <EyeIcon size={size} color="var(--status-success-text, #56D364)" />;
    }
  };

  const getRoleBadgeStyle = (role) => {
    switch (role) {
      case 'Admin':
        return { 
          bg: 'var(--cta-bg, rgba(229, 139, 42, 0.16))', 
          text: 'var(--accent-text, #F5B95C)', 
          border: 'var(--accent-border, rgba(245, 185, 92, 0.42))',
          btnGradient: 'var(--accent-primary, #E58B2A)',
          btnColor: 'var(--btn-primary-text, #17191D)',
          topBorder: 'var(--accent-primary, #E58B2A)'
        };
      case 'Purchase':
      case 'Manager':
        return { 
          bg: 'var(--cta-bg, rgba(229, 139, 42, 0.16))', 
          text: 'var(--cta-text, #F5B95C)', 
          border: 'var(--cta-border, rgba(245, 185, 92, 0.42))',
          btnGradient: 'var(--cta-primary, #E58B2A)',
          btnColor: 'var(--btn-primary-text, #17191D)',
          topBorder: 'var(--accent-primary, #E58B2A)'
        };
      case 'Sales':
      case 'Worker':
      default:
        return { 
          bg: 'var(--status-success-bg, rgba(46, 160, 67, 0.16))', 
          text: 'var(--status-success-text, #56D364)', 
          border: 'var(--status-success-border, rgba(46, 160, 67, 0.38))',
          btnGradient: 'var(--brand-green, #22863A)',
          btnColor: '#ffffff',
          topBorder: 'var(--brand-green, #22863A)'
        };
    }
  };

  return (
    <div className="login-page-container">
      {/* Background ambient lighting orbs */}
      <div className="login-ambient-orb-1" />
      <div className="login-ambient-orb-2" />
      <div className="login-ambient-orb-3" />

      {/* Top Navbar Header */}
      <header className="login-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
          <div className="login-brand-logo">
            <Factory size={24} color="var(--btn-primary-text)" />
          </div>
          <div>
            <div className="login-brand-title">
              KASHI NATH <span style={{ color: 'var(--cta-primary)', WebkitTextFillColor: 'var(--cta-primary)' }}>STEELS</span>
            </div>
            <div className="login-brand-subtitle">
              Plant Operations & Inventory ERP Portal
            </div>
          </div>
        </div>

        {toggleTheme && (
          <button
            onClick={toggleTheme}
            className="btn btn-secondary"
            style={{ width: '40px', height: '40px', padding: 0, borderRadius: '10px' }}
            title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
          >
            {theme === 'dark' ? <Sun size={19} color="var(--highlight)" /> : <Moon size={19} color="var(--accent-primary)" />}
          </button>
        )}
      </header>

      {/* Main Content Area */}
      <main className="login-main">
        {!selectedRole ? (
          /* ================= STEP 1: ROLE SELECTION ================= */
          <div className="role-selection-wrapper">
            <div className="role-selection-header">
              <div className="login-badge-pill">
                <Sparkles size={14} />
                <span>SECURE ERP AUTHENTICATION</span>
              </div>
              <h1 className="login-title" style={{ fontSize: '2.1rem' }}>
                Select Your Role
              </h1>
              <p className="login-description" style={{ fontSize: '0.95rem' }}>
                Select your assigned role to proceed to authentication:
              </p>
            </div>

            <div className="role-cards-grid">
              {USER_CREDENTIALS.map((cred) => {
                const badgeStyle = getRoleBadgeStyle(cred.role);

                return (
                  <div
                    key={cred.role}
                    className="role-card-item"
                    style={{ borderTop: `3px solid ${badgeStyle.topBorder}` }}
                  >
                    <div>
                      <div className="role-card-top">
                        <div
                          className="role-icon-box"
                          style={{
                            width: '44px',
                            height: '44px',
                            borderRadius: '12px',
                            backgroundColor: badgeStyle.bg,
                            border: `1.5px solid ${badgeStyle.border}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}
                        >
                          {getRoleIcon(cred.role, 22)}
                        </div>
                        <div>
                          <div className="role-user-name">
                            <span>{cred.title}</span>
                          </div>
                        </div>
                      </div>

                      {cred.description && (
                        <p 
                          className="role-card-desc" 
                          style={{ 
                            marginTop: '1.1rem',
                            fontSize: '0.86rem',
                            lineHeight: '1.55',
                            color: 'var(--text-secondary)'
                          }}
                        >
                          {cred.description}
                        </p>
                      )}
                    </div>

                    <div className="role-card-footer">
                      <button
                        type="button"
                        onClick={() => handleSelectRole(cred)}
                        className="role-signin-btn"
                        style={{ background: badgeStyle.btnGradient, color: badgeStyle.btnColor, width: '100%' }}
                      >
                        <span>Sign In as {cred.role === 'Admin' ? 'Admin' : cred.role}</span>
                        <ArrowRight size={16} color={badgeStyle.btnColor} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* ================= STEP 2: PASSWORD ENTRY PAGE ================= */
          <div className="password-entry-wrapper">
            <div 
              className="password-entry-card"
              style={{ borderTop: `4px solid ${getRoleBadgeStyle(selectedRole.role).topBorder}` }}
            >
              <button 
                type="button"
                onClick={handleBackToRoles}
                className="login-back-btn"
                aria-label="Back to Role Selection"
              >
                <ArrowLeft size={20} strokeWidth={2.4} />
                <span>Back to Role Selection</span>
              </button>

              <div className="selected-role-header">
                <div
                  className="role-icon-box"
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '12px',
                    backgroundColor: getRoleBadgeStyle(selectedRole.role).bg,
                    border: `1.5px solid ${getRoleBadgeStyle(selectedRole.role).border}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}
                >
                  {getRoleIcon(selectedRole.role, 22)}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <span style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-primary)' }}>
                      {selectedRole.title}
                    </span>
                  </div>
                </div>
              </div>

              <h2 className="login-title" style={{ fontSize: '1.5rem', marginBottom: '0.35rem' }}>
                Enter Password
              </h2>
              <p className="login-description" style={{ marginBottom: '1.25rem' }}>
                Please enter your credentials to authenticate and enter the portal.
              </p>

              {errorMessage && (
                <div style={{
                  padding: '0.85rem 1rem',
                  borderRadius: '10px',
                  backgroundColor: 'var(--status-danger-bg)',
                  border: '1px solid var(--status-danger-border)',
                  color: 'var(--status-danger-text)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.65rem',
                  fontSize: '0.85rem',
                  marginBottom: '1.25rem',
                  fontWeight: '600'
                }}>
                  <AlertCircle size={18} style={{ flexShrink: 0 }} />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleSubmitPassword}>
                <div className="login-field-group">
                  <label className="login-field-label">
                    Password
                  </label>
                  <div className="login-input-wrapper">
                    <Lock size={18} className="login-input-icon" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password"
                      required
                      autoFocus
                      className="login-input-field"
                      style={{ paddingRight: '2.8rem' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="login-toggle-password"
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={18} /> : <EyeIcon size={18} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="login-submit-btn"
                  style={{
                    background: getRoleBadgeStyle(selectedRole.role).btnGradient,
                    color: getRoleBadgeStyle(selectedRole.role).btnColor
                  }}
                >
                  <span>{loading ? 'Authenticating...' : `Sign In as ${selectedRole.role === 'Admin' ? 'Admin' : selectedRole.role}`}</span>
                  <ArrowRight size={18} color={getRoleBadgeStyle(selectedRole.role).btnColor} />
                </button>
              </form>

              <div style={{
                marginTop: '1.75rem',
                paddingTop: '1rem',
                borderTop: '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: '0.75rem',
                color: 'var(--text-muted)'
              }}>
                <span>🔒 Role Security Active</span>
                <span>Kashi Nath Steels</span>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="login-footer">
        © 2026 Kashi Nath Steels. All rights reserved. Industrial Steel Inventory & Order Processing System.
      </footer>
    </div>
  );
};
