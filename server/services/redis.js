import Redis from 'ioredis';

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

// In-memory fallback when Redis is not available
let useInMemory = false;
const memoryStore = new Map();

export const redisClient = new Redis(REDIS_URL, {
    maxRetriesPerRequest: 1,
    lazyConnect: true,
    retryStrategy: () => null // Don't retry, fall back to memory
});

redisClient.on('error', (err) => {
    if (!useInMemory) {
        console.warn('⚠️ Redis not available, using in-memory store');
        useInMemory = true;
    }
});

redisClient.on('connect', () => {
    console.log('✅ Redis connected');
    useInMemory = false;
});

export async function connectRedis() {
    try {
        await redisClient.connect();
    } catch (err) {
        console.warn('⚠️ Redis connection failed, using in-memory store for development');
        useInMemory = true;
    }
}

// Generic get/set that works with both Redis and in-memory
async function set(key, value, ttl = 3600) {
    if (useInMemory) {
        memoryStore.set(key, value);
        return;
    }
    await redisClient.set(key, value, 'EX', ttl);
}

async function get(key) {
    if (useInMemory) {
        return memoryStore.get(key) || null;
    }
    return await redisClient.get(key);
}

async function del(key) {
    if (useInMemory) {
        memoryStore.delete(key);
        return;
    }
    await redisClient.del(key);
}

// Room state operations
export async function saveRoomState(roomId, state) {
    await set(`room:${roomId}`, JSON.stringify(state));
}

export async function getRoomState(roomId) {
    const data = await get(`room:${roomId}`);
    return data ? JSON.parse(data) : null;
}

export async function deleteRoom(roomId) {
    await del(`room:${roomId}`);
}

// Player mapping: socketId -> { roomId, nickname, playerId }
export async function savePlayerMapping(socketId, playerData) {
    await set(`player:${socketId}`, JSON.stringify(playerData));
}

export async function getPlayerMapping(socketId) {
    const data = await get(`player:${socketId}`);
    return data ? JSON.parse(data) : null;
}

export async function deletePlayerMapping(socketId) {
    await del(`player:${socketId}`);
}

// Room code -> roomId lookup
export async function saveRoomCode(roomCode, roomId) {
    await set(`code:${roomCode}`, roomId);
}

export async function getRoomIdByCode(roomCode) {
    return await get(`code:${roomCode}`);
}

export async function deleteRoomCode(roomCode) {
    await del(`code:${roomCode}`);
}
