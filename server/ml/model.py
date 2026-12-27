"""
OliveGuard — CBAM attention layers, EfficientNetB0 model, and image preprocessing.
"""

import os
import io
import logging
import numpy as np
from PIL import Image
import tensorflow as tf
from tensorflow.keras.applications import EfficientNetB0
from tensorflow.keras import layers, models, Model

from ml.constants import CLASS_NAMES

logger = logging.getLogger("oliveguard.ml")


# ═══════════════════════════════════════════════════════════════════════════════
# CBAM Attention Layers (must match the training notebook exactly)
# ═══════════════════════════════════════════════════════════════════════════════

class ChannelAttention(layers.Layer):
    """Channel Attention: learns WHAT features are important."""

    def __init__(self, reduction_ratio=16, **kwargs):
        super().__init__(**kwargs)
        self.reduction_ratio = reduction_ratio

    def build(self, input_shape):
        channels = input_shape[-1]
        reduced = max(channels // self.reduction_ratio, 1)
        self.fc1 = layers.Dense(reduced, activation="relu", use_bias=False)
        self.fc2 = layers.Dense(channels, use_bias=False)

    def call(self, x):
        avg_pool = tf.reduce_mean(x, axis=[1, 2], keepdims=True)
        avg_out = self.fc2(self.fc1(avg_pool))
        max_pool = tf.reduce_max(x, axis=[1, 2], keepdims=True)
        max_out = self.fc2(self.fc1(max_pool))
        attention = tf.nn.sigmoid(avg_out + max_out)
        return x * attention

    def get_config(self):
        config = super().get_config()
        config.update({"reduction_ratio": self.reduction_ratio})
        return config


class SpatialAttention(layers.Layer):
    """Spatial Attention: learns WHERE to focus."""

    def __init__(self, kernel_size=7, **kwargs):
        super().__init__(**kwargs)
        self.kernel_size = kernel_size

    def build(self, input_shape):
        self.conv = layers.Conv2D(
            1, self.kernel_size, padding="same", activation="sigmoid", use_bias=False
        )

    def call(self, x):
        avg_pool = tf.reduce_mean(x, axis=-1, keepdims=True)
        max_pool = tf.reduce_max(x, axis=-1, keepdims=True)
        concat = tf.concat([avg_pool, max_pool], axis=-1)
        attention = self.conv(concat)
        return x * attention

    def get_config(self):
        config = super().get_config()
        config.update({"kernel_size": self.kernel_size})
        return config


class CBAM(layers.Layer):
    """Convolutional Block Attention Module: Channel → Spatial attention."""

    def __init__(self, reduction_ratio=16, kernel_size=7, **kwargs):
        super().__init__(**kwargs)
        self.reduction_ratio = reduction_ratio
        self.kernel_size = kernel_size

    def build(self, input_shape):
        self.channel_attention = ChannelAttention(self.reduction_ratio)
        self.spatial_attention = SpatialAttention(self.kernel_size)

    def call(self, x):
        x = self.channel_attention(x)
        x = self.spatial_attention(x)
        return x

    def get_config(self):
        config = super().get_config()
        config.update({"reduction_ratio": self.reduction_ratio, "kernel_size": self.kernel_size})
        return config


# Custom objects registry for model loading
CUSTOM_OBJECTS = {
    "ChannelAttention": ChannelAttention,
    "SpatialAttention": SpatialAttention,
    "CBAM": CBAM,
}


# ═══════════════════════════════════════════════════════════════════════════════
# Model architecture
# ═══════════════════════════════════════════════════════════════════════════════

def create_model():
    """Reconstructs the EfficientNetB0 + CBAM model architecture used in training."""
    base_model = EfficientNetB0(input_shape=(224, 224, 3), include_top=False, weights="imagenet")
    base_model.trainable = False

    inputs = layers.Input(shape=(224, 224, 3))
    x = base_model(inputs, training=False)

    # CBAM Attention + Residual
    attention_out = CBAM(reduction_ratio=16, kernel_size=7, name="cbam_block")(x)
    x = layers.Add(name="attention_residual")([x, attention_out])

    # Classifier Head (must match training notebook exactly)
    x = layers.GlobalAveragePooling2D(name="gap")(x)
    x = layers.BatchNormalization(name="bn_head")(x)
    x = layers.Dense(256, name="dense_1")(x)
    x = layers.Activation("swish", name="swish_1")(x)
    x = layers.Dropout(0.3, name="dropout_1")(x)
    x = layers.Dense(128, name="dense_2")(x)
    x = layers.Activation("swish", name="swish_2")(x)
    x = layers.Dropout(0.2, name="dropout_2")(x)
    outputs = layers.Dense(len(CLASS_NAMES), activation="softmax", name="predictions")(x)

    return Model(inputs=inputs, outputs=outputs, name="OliveGuard_CBAM")


# ═══════════════════════════════════════════════════════════════════════════════
# Model loading — supports .keras (full) or .weights.h5 (weights only)
# ═══════════════════════════════════════════════════════════════════════════════

KERAS_MODEL_PATH = "models/olive_model_best.keras"
WEIGHTS_PATH = "models/olive_model_weights.weights.h5"
model = None

# Try 1: Load .keras full model (preferred)
try:
    if os.path.exists(KERAS_MODEL_PATH):
        logger.info("Loading full model from %s", KERAS_MODEL_PATH)
        model = tf.keras.models.load_model(KERAS_MODEL_PATH, custom_objects=CUSTOM_OBJECTS)
        logger.info("Model loaded from .keras format")
except Exception as e:
    logger.warning(".keras load failed, falling back to weights: %s", e)
    model = None

# Try 2: Reconstruct architecture + load weights
if model is None:
    try:
        weights_file = WEIGHTS_PATH if os.path.exists(WEIGHTS_PATH) else "models/olive_model.h5"
        logger.info("Reconstructing model and loading weights from %s", weights_file)
        model = create_model()
        dummy_input = np.zeros((1, 224, 224, 3))
        model(dummy_input)  # build the graph
        model.load_weights(weights_file)
        logger.info("Model weights loaded")
    except Exception as e2:
        logger.critical("Model could not be loaded: diagnosis unavailable", exc_info=e2)
        model = None


# ═══════════════════════════════════════════════════════════════════════════════
# Image preprocessing
# ═══════════════════════════════════════════════════════════════════════════════

def preprocess_image(image_bytes):
    """Preprocess image for EfficientNetB0.
    IMPORTANT: Do NOT rescale to [0,1]. EfficientNetB0 expects raw [0,255]
    pixels and handles normalization internally via include_preprocessing=True.
    """
    img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    img = img.resize((224, 224))
    img_array = np.array(img, dtype=np.float32)  # keep [0, 255] range
    img_array = np.expand_dims(img_array, axis=0)
    return img_array
