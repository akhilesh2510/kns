import React from 'react';
import { useAuth } from '../context/AuthContext';
import { RoleIdentity } from './RoleIdentity';
import { 
  Factory, 
  Download, 
  Sun, 
  Moon, 
  Menu,
  LogOut
} from 'lucide-react';

export const Navbar = ({ onOpenPdfModal, theme, toggleTheme, onToggleMobileSidebar }) => {
  const { currentUser, logout, isAdmin, canDownloadPdf } = useAuth();

  return (
    <header className="app-header-navbar">
      {/* Left Section: Mobile Menu Toggle + Brand Header */}
      <div className="navbar-left-group">
        {/* Hamburger Menu Toggle (Mobile Only) */}
        <button
          onClick={onToggleMobileSidebar}
          className="btn btn-secondary show-mobile navbar-menu-btn"
          title="Open Navigation Menu"
        >
          <Menu size={19} />
        </button>

        <div className="navbar-brand-wrapper">
          <div className="navbar-brand-logo">
            <Factory size={20} color="var(--btn-primary-text)" />
          </div>
          <div style={{ minWidth: 0, overflow: 'hidden' }}>
            <h1 className="navbar-brand-title">
              <span className="hide-small-mobile">
                KASHI NATH <span style={{ color: 'var(--cta-primary)', WebkitTextFillColor: 'var(--cta-primary)' }}>STEELS</span>
              </span>
              <span className="show-small-mobile">
                KN <span style={{ color: 'var(--cta-primary)', WebkitTextFillColor: 'var(--cta-primary)' }}>STEELS</span>
              </span>
            </h1>
            <p className="hide-mobile navbar-brand-subtitle">
              Inventory &amp; Dispatch Portal (INR ₹)
            </p>
          </div>
        </div>
      </div>

      {/* Action Controls & User Profile */}
      <div className="navbar-right-group">
        {/* PDF Download Direct Shortcut */}
        {onOpenPdfModal && (
          <button
            onClick={onOpenPdfModal}
            className="btn btn-cta hide-mobile"
            title="Download Steel Inventory PDF Report"
            style={{ padding: '0.45rem 0.75rem', fontSize: '0.78rem' }}
          >
            <Download size={15} />
            <span>Download Stock PDF</span>
          </button>
        )}

        {/* Theme Switcher */}
        <button
          onClick={toggleTheme}
          className="btn btn-secondary navbar-icon-btn"
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`}
        >
          {theme === 'dark' ? <Sun size={17} color="var(--highlight)" /> : <Moon size={17} color="var(--accent-primary)" />}
        </button>

        {/* Unified Role Identity Component */}
        <RoleIdentity />

        {/* Direct Logout Button */}
        <button
          onClick={logout}
          className="btn btn-secondary navbar-logout-btn"
          title={`Log Out (${currentUser.name})`}
        >
          <LogOut size={16} color="var(--status-danger-text)" />
          <span className="hide-mobile" style={{ fontSize: '0.8rem', fontWeight: '600' }}>Log Out</span>
        </button>
      </div>
    </header>
  );
};
