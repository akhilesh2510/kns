import React from 'react';
import { RoleIdentity } from './RoleIdentity';

/**
 * RoleBadge - Backwards-compatible wrapper delegating to the unified RoleIdentity component.
 */
export const RoleBadge = (props) => {
  return <RoleIdentity {...props} />;
};

export default RoleBadge;
