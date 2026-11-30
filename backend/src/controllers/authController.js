const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { recordAudit } = require('../modules/shared/audit/auditService');
const { isLocked, recordFailure, clearFailures } = require('../modules/shared/loginLockout');

const signToken = (user, aud = 'warehouse') => jwt.sign({
  id: user._id,
  aud,
  token_version: user.token_version || 0,
}, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

const login = async (req, res, next) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ success: false, message: 'Username and password required' });
    const normalized = String(username).trim().toLowerCase();
    if (isLocked(req, normalized)) {
      return res.status(423).json({ success: false, code: 'LOGIN_LOCKED', message: 'Too many failed login attempts. Try again in 15 minutes.' });
    }
    const user = await User.findOne({ username: normalized }).select('+password');
    if (!user || !user.active) {
      recordFailure(req, normalized);
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }
    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      recordFailure(req, normalized);
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }
    clearFailures(req, normalized);
    const token = signToken(user, 'warehouse');
    const userObj = user.toObject(); delete userObj.password;
    res.json({ success: true, token, user: userObj });
  } catch (err) { next(err); }
};

const getMe = async (req, res) => res.json({ success: true, user: req.user });

const createUser = async (req, res, next) => {
  try {
    const { username, password, role, name, portals, factory_roles, active } = req.body;
    const user = await User.create({
      username,
      password,
      role,
      name,
      portals: Array.isArray(portals) ? portals : ['warehouse'],
      factory_roles: Array.isArray(factory_roles) ? factory_roles : [],
      active: active !== undefined ? active : true,
    });
    const userObj = user.toObject(); delete userObj.password;
    await recordAudit({
      actor: req.user._id,
      module: 'warehouse',
      action: 'USER_UPDATED',
      entity: 'User',
      entityId: user._id,
      before: null,
      after: userObj,
    });
    res.status(201).json({ success: true, user: userObj });
  } catch (err) { next(err); }
};

const getUsers = async (req, res, next) => {
  try {
    const users = await User.find({}).select('-password').sort({ createdAt: -1 });
    res.json({ success: true, count: users.length, users });
  } catch (err) { next(err); }
};

const updateUser = async (req, res, next) => {
  try {
    const { name, role, active, password, portals, factory_roles } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    const before = user.toObject();
    if (name) user.name = name;
    if (role) user.role = role;
    if (active !== undefined) user.active = active;
    if (password) user.password = password;
    if (portals !== undefined) user.portals = portals;
    if (factory_roles !== undefined) user.factory_roles = factory_roles;
    if (role !== undefined || active !== undefined || password !== undefined ||
      portals !== undefined || factory_roles !== undefined) {
      user.token_version = (user.token_version || 0) + 1;
    }
    await user.save();
    await recordAudit({
      actor: req.user._id,
      module: 'warehouse',
      action: 'USER_UPDATED',
      entity: 'User',
      entityId: user._id,
      before,
      after: user.toObject(),
    });
    const userObj = user.toObject(); delete userObj.password;
    res.json({ success: true, user: userObj });
  } catch (err) { next(err); }
};

module.exports = { login, getMe, createUser, getUsers, updateUser };
