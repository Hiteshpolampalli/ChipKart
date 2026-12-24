// Order workflow vocabulary shared by every API module.

export const STAGES = [
  { n: 1, key: 'received', label: 'Order Received', short: 'Received' },
  { n: 2, key: 'spec', label: 'Specification Confirmation', short: 'Specification' },
  { n: 3, key: 'stock', label: 'Stock Verification', short: 'Stock check' },
  { n: 4, key: 'production', label: 'Production Started', short: 'Production' },
  { n: 5, key: 'qc', label: 'Quality Inspection', short: 'Inspection' },
  { n: 6, key: 'verification', label: 'Customer Product Verification', short: 'Customer check' },
  { n: 7, key: 'approved', label: 'Approved for Dispatch', short: 'Approved' },
  { n: 8, key: 'dispatched', label: 'Dispatched', short: 'Dispatched' },
  { n: 9, key: 'delivered', label: 'Delivered', short: 'Delivered' },
];

export const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'];
export const PRIORITY_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3 };

export const CATEGORIES = [
  'Development Boards',
  'Microcontroller Boards',
  'Displays',
  'Sensors',
  'Smart Home',
  'Power Supplies',
  'Industrial Control',
  'Communication Modules',
];

export const COMPONENT_CATEGORIES = [
  'Microcontrollers',
  'Processors',
  'Sensors',
  'Resistors',
  'Capacitors',
  'PCBs',
  'Displays',
  'Batteries',
  'Connectors',
  'Electronic modules',
  'Power supply units',
  'Communication modules',
];

// none | pending | approved | rejected | modification
export const VERIFICATION_STATUSES = ['none', 'pending', 'approved', 'rejected', 'modification'];

// none | pending | confirmed | changes
export const SPEC_STATUSES = ['none', 'pending', 'confirmed', 'changes'];

export const REJECTION_CATEGORIES = [
  'Wrong product or model',
  'Specification does not match',
  'Wrong colour or finish',
  'Wrong dimensions',
  'Missing or wrong component',
  'Physical damage or poor build quality',
  'Other',
];

export const EMPLOYEE_PERMISSIONS = {
  create: 'Create and edit customer orders',
  production: 'Update production status and progress',
  upload: 'Upload products for customer verification',
  stock: 'Record stock-in and stock-out',
  allOrders: 'See every order, not only assigned ones',
};

export const NOTIFICATION_TYPES = {
  order_new: 'New customer orders',
  order_assigned: 'Order and task assignments',
  spec_request: 'Specifications to confirm',
  spec_confirmed: 'Specifications confirmed by customers',
  mismatch: 'Mismatch alerts',
  verify_request: 'Product verification requests',
  verify_approved: 'Customer approvals',
  verify_rejected: 'Customer rejections',
  verify_modify: 'Modification requests',
  verify_message: 'Verification replies and reminders',
  stock_low: 'Low-stock alerts',
  stock_short: 'Orders short of components',
  delay: 'Production delays and overdue orders',
  deadline: 'Upcoming deadlines',
  order_status: 'Order status changes',
  order_done: 'Completed orders',
  feedback: 'Customer feedback and replies',
  account: 'Account and access',
};

// The only stage changes staff may make by hand. Entering stage 6 happens by
// submitting a verification request; entering stage 7 needs the customer's approval.
export function stageChangeError(order, to, ctx) {
  const from = order.stage;
  if (!Number.isInteger(to) || to < 1 || to > 9) return 'Unknown stage.';
  if (to === from) return 'The order is already at this stage.';
  if (from === 9) return 'This order has been delivered and is closed.';
  if (to < from) {
    if (ctx.role !== 'admin') return 'Only an admin can move an order back.';
    if (from >= 8) return 'A dispatched order cannot be moved back.';
    if (to === 6) return 'Upload the product again to restart customer verification.';
    return null;
  }
  if (to === 2) return 'Send the specification to the customer to start confirmation.';
  if (to === 6) return 'Upload product photographs to start customer verification.';
  if (to >= 7 && order.verification_status !== 'approved')
    return 'The customer has not approved this product yet. Dispatch stays locked until they do.';
  if (to > from + 1) return `Complete "${STAGES[from].label}" first.`;
  if (to >= 3 && order.spec_status !== 'confirmed') return 'The customer has not confirmed the specification yet. The order cannot move on until they do.';
  if (to === 4 && ctx.parts === 0) return 'Add the required components before starting production.';
  if (to === 4 && ctx.short > 0)
    return `${ctx.short} required component${ctx.short > 1 ? 's are' : ' is'} not available. Add stock before starting production.`;
  if (to === 4 && ctx.unchecked > 0)
    return `${ctx.unchecked} component${ctx.unchecked > 1 ? 's' : ''} still ${ctx.unchecked > 1 ? 'have' : 'has'} to be checked against the order.`;
  if (to === 5 && order.progress < 100) return 'Set production progress to 100% before quality inspection.';
  return null;
}
