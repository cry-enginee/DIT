"""Ephemeral, loopback-only Blender bridge. No add-on or preference changes."""
import atexit
import contextlib
import io
import json
import os
import secrets
import socket
import sys
import threading
import traceback
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from jsonrpyc2 import RPC, RPCInternalError

class Target:
    def __init__(self):
        self.scope = {'__name__': '__aardio__', 'bpy': bpy}

    def ping(self):
        return {'bridgeVersion': 1, 'pid': os.getpid(), 'blenderVersion': bpy.app.version_string,
                'mainThread': threading.current_thread() is threading.main_thread(),
                'scene': bpy.context.scene.name, 'objectCount': len(bpy.context.scene.objects)}

    def exec(self, code, args=None):
        self.scope['args'] = args if args is not None else {}
        self.scope.pop('result', None)
        out, err = io.StringIO(), io.StringIO()
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                exec(compile(code, '<aardio>', 'exec'), self.scope, self.scope)
            response = {'result': self.scope.get('result'), 'stdout': out.getvalue(), 'stderr': err.getvalue()}
            json.dumps(response, allow_nan=False)
            return response
        except Exception as e:
            raise RPCInternalError({'message': str(e), 'traceback': traceback.format_exc(),
                                    'stdout': out.getvalue(), 'stderr': err.getvalue()}) from e

    def eval(self, expression):
        value = eval(compile(expression, '<aardio>', 'eval'), self.scope, self.scope)
        json.dumps(value, allow_nan=False)
        return value

    def quit(self):
        def finish():
            bpy.ops.wm.quit_blender()
            return None
        bpy.app.timers.register(finish, first_interval=0.25)
        return True


def start(endpoint_path):
    endpoint_path = os.path.abspath(endpoint_path)
    rpc = RPC(Target(), watch=False, stdin=False, stdout=False)
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.bind(('127.0.0.1', 0))
    listener.listen(8)
    listener.setblocking(False)
    token = secrets.token_hex(32)
    clients = {}
    max_frame = 16 * 1024 * 1024

    def drop(connection):
        clients.pop(connection, None)
        connection.close()

    def dispatch(message):
        if isinstance(message, list):
            if not message:
                return rpc._error_response(None, -32600)
            replies = [dispatch(item) for item in message]
            return [reply for reply in replies if reply is not None] or None
        if not isinstance(message, dict):
            return rpc._error_response(None, -32600)
        supplied = message.get('token')
        if not isinstance(supplied, str) or not secrets.compare_digest(supplied, token):
            return {'jsonrpc': '2.0', 'id': message.get('id'), 'error': {'code': -32001, 'message': 'Unauthorized'}}
        if message.get('method') not in {'ping', 'exec', 'eval', 'quit'}:
            if 'id' in message:
                return rpc._error_response(message['id'], -32601)
            return None
        return rpc.dispatch(message)

    def tick():
        try:
            connection, _ = listener.accept()
            if len(clients) >= 8:
                connection.close()
            else:
                connection.setblocking(False)
                clients[connection] = {'input': bytearray(), 'output': bytearray()}
        except BlockingIOError:
            pass
        for connection, state in list(clients.items()):
            try:
                try:
                    data = connection.recv(65536)
                    if not data:
                        drop(connection)
                        continue
                    state['input'].extend(data)
                except BlockingIOError:
                    pass
                if len(state['input']) > max_frame:
                    drop(connection)
                    continue
                # One complete request per client per tick, always on Blender's main thread.
                if not state['output'] and b'\n' in state['input']:
                    line, state['input'] = state['input'].split(b'\n', 1)
                    try:
                        message = json.loads(line)
                    except (ValueError, UnicodeError) as e:
                        response = rpc._error_response(None, -32700, str(e))
                    else:
                        response = dispatch(message)
                    if response is not None:
                        encoded = (json.dumps(response, ensure_ascii=False, allow_nan=False) + '\n').encode('utf-8')
                        if len(encoded) > max_frame:
                            request_id = response.get('id') if isinstance(response, dict) else None
                            encoded = (json.dumps(rpc._error_response(request_id, -32603, 'Response exceeds 16 MiB')) + '\n').encode('utf-8')
                        state['output'].extend(encoded)
                if state['output']:
                    try:
                        sent = connection.send(state['output'][:65536])
                        if not sent:
                            drop(connection)
                            continue
                        del state['output'][:sent]
                    except BlockingIOError:
                        pass
            except (ConnectionError, OSError):
                drop(connection)
        return 0.02

    def cleanup():
        for connection in list(clients):
            drop(connection)
        listener.close()
        try:
            os.remove(endpoint_path)
        except FileNotFoundError:
            pass

    atexit.register(cleanup)
    bpy.app.timers.register(tick, first_interval=0.02, persistent=True)
    descriptor = {'host': '127.0.0.1', 'port': listener.getsockname()[1], 'token': token,
                  'pid': os.getpid(), 'bridgeVersion': 1, 'sessionFile': endpoint_path}
    with open(endpoint_path + '.tmp', 'w', encoding='utf-8') as f:
        json.dump(descriptor, f)
    os.replace(endpoint_path + '.tmp', endpoint_path)

if __name__ == '__main__':
    endpoint_path = sys.argv[sys.argv.index('--') + 1]
    try:
        start(endpoint_path)
    except Exception:
        with open(endpoint_path + '.error', 'w', encoding='utf-8') as f:
            f.write(traceback.format_exc())
        raise
