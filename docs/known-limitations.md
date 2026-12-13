# Known limitations

- Fields may use Mongoose's reserved names (`collection`, `emit`, `errors`, `get`, `init`, `isModified`, `isNew`, `listeners`, `populated`, `remove`, `removeListener`, `save`): RollSafe still validates them (tested with required number fields), but a passing check does not mean your own code can safely use them, because a field such as `save` or `get` can hide the Mongoose method of the same name. Some other names, such as `validate`, `toObject` and `toString`, are rejected.
