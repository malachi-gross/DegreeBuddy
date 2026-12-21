import hashlib
import json


def stable_hash(obj) -> str:
    """Order-independent content hash for dicts/lists/strings."""
    data = obj if isinstance(obj, str) else json.dumps(obj, sort_keys=True, default=str, ensure_ascii=False)
    return hashlib.sha256(data.encode()).hexdigest()
