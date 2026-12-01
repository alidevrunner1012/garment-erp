const permissions = Object.freeze({
  'factory.dashboard.view': ['factory_admin', 'management', 'merchandiser', 'purchase', 'store', 'lab_coordinator', 'quality', 'cutting', 'production', 'jobwork_manager', 'finishing', 'packing', 'dispatch', 'accounts'],
  'factory.purchase.manage': ['purchase', 'factory_admin', 'management'],
  'factory.store.manage': ['store', 'factory_admin'],
  'factory.lab.enter': ['lab_coordinator', 'factory_admin'],
  'factory.lab.approve': ['quality', 'factory_admin'],
  'factory.fabric.approve': ['quality', 'factory_admin'],
  'factory.quality.manage': ['quality', 'factory_admin'],
  'factory.materials.view': ['store', 'lab_coordinator', 'quality', 'cutting', 'factory_admin', 'management'],
  'factory.lab.view': ['lab_coordinator', 'quality', 'factory_admin', 'management'],
  'factory.merchandising.manage': ['merchandiser', 'factory_admin'],
  'factory.cutting.manage': ['cutting', 'factory_admin', 'management'],
  'factory.production.manage': ['production', 'factory_admin', 'management'],
  'factory.jobwork.manage': ['jobwork_manager', 'factory_admin', 'management'],
  'factory.finishing.manage': ['finishing', 'factory_admin', 'management'],
  'factory.packing.manage': ['packing', 'factory_admin', 'management'],
  'factory.dispatch.manage': ['dispatch', 'factory_admin', 'management'],
  'factory.approve.management': ['management', 'factory_admin'],
  'factory.accounts.manage': ['accounts', 'factory_admin', 'management'],
  'factory.merchandising.view': ['merchandiser', 'factory_admin', 'management'],
  'factory.po.cancel': ['merchandiser', 'factory_admin', 'management'],
});

const requirePermission = (permission) => (req, res, next) => {
  const allowed = permissions[permission];
  if (!allowed) return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Permission is not registered' });
  const roles = Array.isArray(req.user?.factory_roles) ? req.user.factory_roles : [];
  if (!allowed.some((role) => roles.includes(role))) {
    return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Insufficient factory permission' });
  }
  next();
};

module.exports = { permissions, requirePermission };
