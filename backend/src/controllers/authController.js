const jwt = require('jsonwebtoken');
const User = require('../models/User');

const signToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

const login = async (req, res, next) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ success: false, message: 'Username and password required' });
    const user = await User.findOne({ username: username.toLowerCase() }).select('+password');
    if (!user || !user.active) return res.status(401).json({ success: false, message: 'Invalid credentials' });
    const isMatch = await user.matchPassword(password);
    if (!isMatch) return res.status(401).json({ success: false, message: 'Invalid credentials' });
    const token = signToken(user._id);
    const userObj = user.toObject(); delete userObj.password;
    res.json({ success: true, token, user: userObj });
  } catch (err) { next(err); }
};

const getMe = async (req, res) => res.json({ success: true, user: req.user });

const createUser = async (req, res, next) => {
  try {
    const { username, password, role, name } = req.body;
    const user = await User.create({ username, password, role, name });
    const userObj = user.toObject(); delete userObj.password;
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
    const { name, role, active, password } = req.body;
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    if (name) user.name = name;
    if (role) user.role = role;
    if (active !== undefined) user.active = active;
    if (password) user.password = password;
    await user.save();
    const userObj = user.toObject(); delete userObj.password;
    res.json({ success: true, user: userObj });
  } catch (err) { next(err); }
};

module.exports = { login, getMe, createUser, getUsers, updateUser };
