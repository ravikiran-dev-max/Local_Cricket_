import React from 'react';

const STATUS_CLASS_MAP = {
  Active: 'lc-badge-green',
  Verified: 'lc-badge-green',
  Approved: 'lc-badge-green',
  'Phone Verified': 'lc-badge-blue',
  'Pending Admin Verification': 'lc-badge-amber',
  'Pending Review': 'lc-badge-amber',
  'Not Submitted': 'lc-badge-slate',
  Individual: 'lc-badge-purple',
  Unverified: 'lc-badge-slate',
  Pending: 'lc-badge-amber',
  'Under Review': 'lc-badge-blue',
  'Waiting for Information': 'lc-badge-purple',
  Resolved: 'lc-badge-green',
  Accepted: 'lc-badge-green',
  Sold: 'lc-badge-green',
  Live: 'lc-badge-green',
  Ongoing: 'lc-badge-green',
  Completed: 'lc-badge-blue',
  Scheduled: 'lc-badge-blue',
  Upcoming: 'lc-badge-blue',
  'Registration Open': 'lc-badge-blue',
  Ready: 'lc-badge-blue',
  'Currently Bidding': 'lc-badge-amber',
  Paused: 'lc-badge-amber',
  'Innings Break': 'lc-badge-amber',
  'Re-auction Eligible': 'lc-badge-purple',
  Declined: 'lc-badge-red',
  Rejected: 'lc-badge-red',
  Blocked: 'lc-badge-red',
  Suspended: 'lc-badge-red',
  Canceled: 'lc-badge-red',
  Expired: 'lc-badge-slate',
  Unsold: 'lc-badge-slate',
  Withdrawn: 'lc-badge-slate',
  Draft: 'lc-badge-slate'
};

export default function StatusBadge({ status }) {
  const cls = STATUS_CLASS_MAP[status] || 'lc-badge-slate';
  return <span className={`lc-badge ${cls}`}>{status || 'Unknown'}</span>;
}
