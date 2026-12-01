const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6 },
    role: {
      type: String,
      enum: ['developer', 'admin', 'employee', 'manager', 'cashier', 'storekeeper'],
      default: 'employee',
    },
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', default: null },
    companyName: { type: String, trim: true, default: '' },
    tinNumber: { type: String, trim: true, default: '', index: true },
    phone: { type: String, trim: true, default: '' },
    telegramChatId: { type: String, trim: true, default: '' },
    avatar: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    // Granular CRUD and capability permission overrides for this individual employee
    customPermissions: { type: Object, default: null },
    // OTP fields for 2-step login
    otpHash:   { type: String, default: null },
    otpExpiry: { type: Date,   default: null },
    deletedAt: { type: Date,   default: null },
    deletedBy: { type: String, default: null },
    deletedFrom: { type: String, default: null },
  },
  { timestamps: true }
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.matchPassword = async function (enteredPassword) {
  return bcrypt.compare(enteredPassword, this.password);
};

module.exports = mongoose.model('User', userSchema);
