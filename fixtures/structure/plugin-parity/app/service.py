from app.models import _hidden, shown


def run():
    return _hidden() + shown()
