import argparse
import logging
import signal
import socket
import threading
from contextlib import suppress


BUFFER_SIZE = 64 * 1024


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Forward a LAN-facing TCP port to a local proxy port for Orange Pi access.",
    )
    parser.add_argument("--listen-host", default="0.0.0.0")
    parser.add_argument("--listen-port", type=int, default=17897)
    parser.add_argument("--target-host", default="127.0.0.1")
    parser.add_argument("--target-port", type=int, default=7897)
    parser.add_argument("--log-file")
    return parser.parse_args()


def configure_logging(log_file: str | None) -> None:
    handlers: list[logging.Handler] = []
    if log_file:
        handlers.append(logging.FileHandler(log_file, encoding="utf-8"))
    else:
        handlers.append(logging.StreamHandler())
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=handlers,
    )


def close_quietly(sock: socket.socket) -> None:
    with suppress(OSError):
        sock.shutdown(socket.SHUT_RDWR)
    with suppress(OSError):
        sock.close()


def pipe(src: socket.socket, dst: socket.socket) -> None:
    try:
        while True:
            data = src.recv(BUFFER_SIZE)
            if not data:
                break
            dst.sendall(data)
    except OSError:
        pass
    finally:
        close_quietly(src)
        close_quietly(dst)


def handle_client(client: socket.socket, target_host: str, target_port: int) -> None:
    upstream = socket.create_connection((target_host, target_port))
    threading.Thread(target=pipe, args=(client, upstream), daemon=True).start()
    threading.Thread(target=pipe, args=(upstream, client), daemon=True).start()


def serve(listen_host: str, listen_port: int, target_host: str, target_port: int) -> None:
    stop_event = threading.Event()
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind((listen_host, listen_port))
    server.listen(128)
    server.settimeout(1.0)

    def stop_handler(signum: int, _frame: object) -> None:
        logging.info("received signal %s, shutting down", signum)
        stop_event.set()

    for signum in (signal.SIGINT, signal.SIGTERM):
        with suppress(ValueError):
            signal.signal(signum, stop_handler)

    logging.info(
        "listening on %s:%s and forwarding to %s:%s",
        listen_host,
        listen_port,
        target_host,
        target_port,
    )
    try:
        while not stop_event.is_set():
            try:
                client, address = server.accept()
            except TimeoutError:
                continue
            except OSError:
                if stop_event.is_set():
                    break
                raise
            logging.info("accepted connection from %s:%s", address[0], address[1])
            threading.Thread(
                target=handle_client,
                args=(client, target_host, target_port),
                daemon=True,
            ).start()
    finally:
        close_quietly(server)


def main() -> None:
    args = parse_args()
    configure_logging(args.log_file)
    serve(args.listen_host, args.listen_port, args.target_host, args.target_port)


if __name__ == "__main__":
    main()
