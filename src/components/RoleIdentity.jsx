import React from 'react';
import { useAuth } from '../context/AuthContext';
import { ShieldCheck, Briefcase, TrendingUp } from 'lucide-react';
import './RoleIdentity.css';

/**
 * Unified Role Identity Component
 * Renders consistent, premium role identity for Manager, Sales, Admin and supported variants.
 * 
 * Structure:
 * - Professional role-specific icon inside a small rounded-square container
 * - Role name as primary heading
 * - Subtle secondary description (e.g., Manager → Management Dashboard)
 * - Subtle active session status indicator dot
 */
export const RoleIdentity = ({ className = '', showStatus = true, compact = false }) => {
  const { currentUser } = useAuth();
  const role = currentUser?.role || 'Sales';

  // Dynamic role configuration: maintains unified dimensions & typography across all roles
  const getRoleConfig = () => {
    switch (role) {
      case 'Admin':
        return {
          title: 'Admin',
          subtitle: 'Administration Dashboard',
          icon: ShieldCheck,
          accentColor: 'var(--accent-primary, #e58b2a)',
          iconBg: 'rgba(229, 139, 42, 0.12)',
          iconBorder: 'rgba(229, 139, 42, 0.25)',
          ariaLabel: 'Logged in as Administrator'
        };

      case 'Purchase':
      case 'Manager':
      case 'Inventory Manager':
        return {
          title: role === 'Manager' ? 'Manager' : 'Purchase',
          subtitle: role === 'Manager' ? 'Management Dashboard' : 'Purchase Dashboard',
          icon: Briefcase,
          accentColor: 'var(--cta-primary, #f5b95c)',
          iconBg: 'rgba(245, 185, 92, 0.12)',
          iconBorder: 'rgba(245, 185, 92, 0.25)',
          ariaLabel: `Logged in as ${role === 'Manager' ? 'Manager' : 'Purchase'}`
        };

      case 'Sales':
      case 'Sales Staff':
      case 'Worker':
      case 'Viewer':
      default:
        return {
          title: 'Sales',
          subtitle: 'Sales Dashboard',
          icon: TrendingUp,
          accentColor: '#10b981',
          iconBg: 'rgba(16, 185, 129, 0.12)',
          iconBorder: 'rgba(16, 185, 129, 0.25)',
          ariaLabel: 'Logged in as Sales'
        };
    }
  };

  const config = getRoleConfig();
  const Icon = config.icon;

  return (
    <div 
      className={`role-identity-card ${compact ? 'compact' : ''} ${className}`}
      role="region"
      aria-label={config.ariaLabel}
    >
      {/* Role-Specific Icon inside rounded-square container */}
      <div 
        className="role-identity-icon-box"
        style={{
          backgroundColor: config.iconBg,
          borderColor: config.iconBorder
        }}
        aria-hidden="true"
      >
        <Icon 
          size={compact ? 13 : 15} 
          color={config.accentColor} 
          strokeWidth={2.2} 
        />
      </div>

      {/* Role Name & Secondary Description */}
      <div className="role-identity-text">
        <div className="role-identity-heading-row">
          <span className="role-identity-title">{config.title}</span>
          {showStatus && (
            <span 
              className="role-identity-status-dot" 
              title="Active Session"
              aria-label="Active"
            />
          )}
        </div>
        <span className="role-identity-subtitle">{config.subtitle}</span>
      </div>
    </div>
  );
};
