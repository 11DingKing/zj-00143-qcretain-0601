const mongoose = require('mongoose');

const inspectionItemSchema = new mongoose.Schema({
  code: {
    type: String,
    required: true,
    unique: true,
  },
  name: {
    type: String,
    required: true,
  },
  category: {
    type: String,
    required: true,
    enum: ['heavy_metal', 'microbe', 'ph', 'colorant'],
  },
  unit: {
    type: String,
    required: true,
  },
  minLimit: {
    type: Number,
    default: null,
  },
  maxLimit: {
    type: Number,
    required: true,
  },
  description: {
    type: String,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
}, {
  timestamps: true,
});

module.exports = mongoose.model('InspectionItem', inspectionItemSchema);
