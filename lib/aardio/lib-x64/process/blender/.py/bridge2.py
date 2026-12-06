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
from jsonrpyc2 import RPC, RPCInternalError, RPCInvalidParams

# Per-stream UTF-8 budget. Even JSON's worst-case 6x escaping of both
# streams stays below the 16 MiB wire limit, leaving room for the result.
DEFAULT_LOG_LIMIT = 1024 * 1024
MAX_LOG_LIMIT = 1024 * 1024


class BoundedLog(io.TextIOBase):
    """Append-only text capture; bounds retained memory during write()."""
    encoding = 'utf-8'
    errors = 'backslashreplace'

    def __init__(self, limit):
        self.limit = limit
        self.total_bytes = 0
        self.kept_bytes = 0
        self.truncated = False
        self.text = io.StringIO()

    def writable(self):
        return True

    def write(self, text):
        if self.closed:
            raise ValueError('write to closed log')
        if not isinstance(text, str):
            raise TypeError('write() requires str')
        # Do not create an unbounded encoded copy of a large write.
        for offset in range(0, len(text), 8192):
            raw = text[offset:offset + 8192].encode('utf-8', 'backslashreplace')
            self.total_bytes += len(raw)
            if not self.truncated:
                prefix = raw[:max(0, self.limit - self.kept_bytes)].decode('utf-8', 'ignore')
                kept = len(prefix.encode('utf-8'))
                self.text.write(prefix)
                self.kept_bytes += kept
                self.truncated = kept < len(raw)
        return len(text)

    def getvalue(self):
        return self.text.getvalue()

    def stats(self):
        return {'totalBytes': self.total_bytes, 'keptBytes': self.kept_bytes,
                'truncated': self.truncated}


def log_limit(options):
    if options is None:
        return DEFAULT_LOG_LIMIT
    if not isinstance(options, dict) or set(options) - {'logLimitBytes'}:
        raise RPCInvalidParams('exec options must contain only logLimitBytes')
    limit = options.get('logLimitBytes', DEFAULT_LOG_LIMIT)
    if type(limit) is not int or not 0 <= limit <= MAX_LOG_LIMIT:
        raise RPCInvalidParams(f'logLimitBytes must be an integer from 0 to {MAX_LOG_LIMIT}')
    return limit


class Target:
    def __init__(self):
        self.scope = {'__name__': '__aardio__', 'bpy': bpy}

    def ping(self):
        return {'bridgeVersion': 1, 'bridgeRevision': 2,
                'capabilities': {'execOptions': True, 'boundedLogs': True, 'executionErrors': True},
                'defaultLogLimitBytes': DEFAULT_LOG_LIMIT, 'maxLogLimitBytes': MAX_LOG_LIMIT,
                'pid': os.getpid(), 'blenderVersion': bpy.app.version_string,
                'mainThread': threading.current_thread() is threading.main_thread(),
                'scene': bpy.context.scene.name, 'objectCount': len(bpy.context.scene.objects)}

    def exec(self, code, args=None, options=None):
        limit = log_limit(options)  # Validate before changing scope or running code.
        self.scope['args'] = args if args is not None else {}
        self.scope.pop('result', None)
        out, err = BoundedLog(limit), BoundedLog(limit)
        phase = 'compile'
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                compiled = compile(code, '<aardio>', 'exec')
                phase = 'execute'
                exec(compiled, self.scope, self.scope)
            phase = 'serialize'
            response = {'result': self.scope.get('result'), 'stdout': out.getvalue(), 'stderr': err.getvalue(),
                        'logs': {'limitBytes': limit, 'stdout': out.stats(), 'stderr': err.stats()}}
            json.dumps(response, allow_nan=False)
            return response
        except BaseException as e:
            # Catch Python control exceptions ONLY at the user-code boundary.
            # This is not a sandbox, cancellation, rollback, or native crash guard.
            raise RPCInternalError({'message': str(e), 'exceptionType': type(e).__name__,
                                    'traceback': traceback.format_exc(), 'phase': phase,
                                    'executionStarted': phase != 'compile',
                                    'stdout': out.getvalue(), 'stderr': err.getvalue(),
                                    'logs': {'limitBytes': limit, 'stdout': out.stats(), 'stderr': err.stats()}}) from e

    def eval(self, expression):
        phase = 'compile'
        try:
            compiled = compile(expression, '<aardio>', 'eval')
            phase = 'execute'
            value = eval(compiled, self.scope, self.scope)
            phase = 'serialize'
            json.dumps(value, allow_nan=False)
            return value
        except BaseException as e:
            raise RPCInternalError({'message': str(e), 'exceptionType': type(e).__name__,
                                    'traceback': traceback.format_exc(), 'phase': phase,
                                    'executionStarted': phase != 'compile'}) from e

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
                            encoded = (json.dumps(rpc._error_response(request_id, -32603, {
                                'message': 'Response exceeds 16 MiB; result was not truncated',
                                'phase': 'serialize', 'executionMayHaveOccurred': True
                            })) + '\n').encode('utf-8')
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
