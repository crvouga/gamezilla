export function closeRoomSocket(socket: WebSocket, reason: string): void {
  socket.onmessage = null;
  socket.onerror = null;
  socket.onclose = null;
  socket.onopen = null;
  if (socket.readyState === WebSocket.CONNECTING) {
    socket.onopen = () => {
      socket.onopen = null;
      socket.close(1000, reason);
    };
  } else if (socket.readyState === WebSocket.OPEN) {
    socket.close(1000, reason);
  }
}
