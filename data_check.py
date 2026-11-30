import pandas as pd

train = pd.read_csv("dataset/train.csv")

print("Columns:")
print(train.columns)

print("\nShape:")
print(train.shape)

print("\nFirst 5 Rows:")
print(train.head())