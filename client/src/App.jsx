import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { SocketProvider } from './context/SocketContext';
import { Home } from './pages/Home';
import { HostDashboard } from './pages/HostDashboard';
import { PlayerGame } from './pages/PlayerGame';
import './App.css';

function App() {
  return (
    <SocketProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/host/:roomCode" element={<HostDashboard />} />
          <Route path="/play" element={<PlayerGame />} />
        </Routes>
      </BrowserRouter>
    </SocketProvider>
  );
}

export default App;
