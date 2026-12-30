import React, { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { SOCKET_ORIGIN } from '../services/api';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const SocketContext = createContext(null);

export function SocketProvider({ children }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [socket, setSocket] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user) {
      if (socket) socket.disconnect();
      setSocket(null);
      return;
    }

    const socketUrl = SOCKET_ORIGIN || window.location.origin;
    const token = localStorage.getItem('lc_auth_token');
    const client = io(socketUrl, {
      withCredentials: true,
      auth: token ? { token } : undefined,
      transports: ['websocket', 'polling']
    });

    client.on('notification:new', (notif) => {
      setUnreadCount((c) => c + 1);
      showToast(notif.title || notif.message, 'success');
    });

    client.on('match:milestoneShoutout', (payload) => {
      showToast(`🔥 SHOUT-OUT: ${payload.label}`, 'success');
    });

    client.on('player:appreciation', (payload) => {
      showToast(`🏅 APPRECIATION UNLOCKED: ${payload.title}`, 'success');
    });

    client.on('match:completed', (payload) => {
      showToast(`🏆 MATCH FINISHED: ${payload.result?.summary || payload.title}`, 'success');
    });

    setSocket(client);
    return () => {
      client.disconnect();
    };
  }, [user?._id]);

  return (
    <SocketContext.Provider value={{ socket, unreadCount, setUnreadCount }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}
