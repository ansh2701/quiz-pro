import { useSocket } from '../context/SocketContext';

// Re-export useSocket as useGameSocket for backwards compatibility
// All game state is now managed in SocketContext
export function useGameSocket() {
    return useSocket();
}
