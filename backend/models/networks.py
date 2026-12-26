"""The proposed network and the two neural baselines of the report."""
import tensorflow as tf
from tensorflow import keras

from models.quantiles import QUANTILES

layers = keras.layers


def compiled(model: keras.Model):
    """The model as a graph function, many times faster than calling it directly."""
    signature = [tf.TensorSpec((None, *model.input_shape[1:]), tf.float32)]
    return tf.function(lambda x: model(x, training=False), input_signature=signature)


def build_hybrid(sequence_length: int = 100, horizon: int = 30) -> keras.Model:
    """Hybrid GRU-Attention (report figure 4.2): 60,442 parameters."""
    inputs = layers.Input(shape=(sequence_length, 1))
    x = layers.GRU(64, return_sequences=True)(inputs)
    x = layers.Dropout(0.25)(x)
    attention = layers.MultiHeadAttention(num_heads=4, key_dim=16)(x, x)
    x = layers.Add()([x, attention])
    x = layers.LayerNormalization()(x)
    x = layers.GRU(64)(x)
    x = layers.Dropout(0.25)(x)
    x = layers.Dense(horizon * len(QUANTILES))(x)
    outputs = layers.Reshape((horizon, len(QUANTILES)))(x)
    return keras.Model(inputs, outputs, name="hybrid")


def build_lstm(sequence_length: int = 100) -> keras.Model:
    """Stacked LSTM baseline: 178,761 parameters, predicts one day at a time."""
    model = keras.Sequential([layers.Input(shape=(sequence_length, 1))], name="lstm")
    for units in (50, 60, 80, 120):
        model.add(layers.LSTM(units, return_sequences=units != 120))
        model.add(layers.Dropout(0.2))
    model.add(layers.Dense(1))
    return model


def build_gru(sequence_length: int = 100, horizon: int = 30) -> keras.Model:
    """Vanilla GRU baseline: 96,384 parameters (the report states 95,000+)."""
    return keras.Sequential(
        [
            layers.Input(shape=(sequence_length, 1)),
            layers.GRU(101, return_sequences=True),
            layers.Dropout(0.25),
            layers.GRU(101),
            layers.Dropout(0.25),
            layers.Dense(horizon),
        ],
        name="gru",
    )
