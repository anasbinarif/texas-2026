const crypto = require('crypto');
const { asyncHandler, NotFoundError } = require('../utils/errors');
const { sendSuccess, sendError, sendValidationError } = require('../utils/response');
const { HTTP_STATUS } = require('../utils/constants');
const logger = require('../utils/logger');

const rooms = {};

function getIO() {
  return require('../server').io;
}

exports.createRoom = asyncHandler(async (req, res) => {
  const { name, maxPlayers } = req.body;

  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    return sendValidationError(res, [{ msg: 'Room name is required', param: 'name' }]);
  }

  const max = Number(maxPlayers) || 6;
  if (max < 2 || max > 10) {
    return sendValidationError(res, [{ msg: 'maxPlayers must be between 2 and 10', param: 'maxPlayers' }]);
  }

  const id = crypto.randomUUID();
  const room = {
    id,
    name: name.trim(),
    players: [],
    status: 'waiting',
    maxPlayers: max,
    createdAt: new Date().toISOString(),
  };

  rooms[id] = room;

  logger.info('Room created:', { id, name: room.name, maxPlayers: max });

  return sendSuccess(res, room, 'Room created successfully', HTTP_STATUS.CREATED);
});

exports.joinRoom = asyncHandler(async (req, res) => {
  const { roomId } = req.params;
  const { playerName } = req.body;

  if (!playerName || typeof playerName !== 'string' || playerName.trim().length === 0) {
    return sendValidationError(res, [{ msg: 'playerName is required', param: 'playerName' }]);
  }

  const room = rooms[roomId];
  if (!room) {
    throw new NotFoundError('Room not found');
  }

  if (room.players.length >= room.maxPlayers) {
    return sendError(res, 'Room is full', HTTP_STATUS.BAD_REQUEST);
  }

  const trimmedName = playerName.trim();
  if (room.players.some((p) => p.name === trimmedName)) {
    return sendError(res, 'Player name already taken in this room', HTTP_STATUS.CONFLICT);
  }

  const player = {
    id: crypto.randomUUID(),
    name: trimmedName,
    joinedAt: new Date().toISOString(),
  };

  room.players.push(player);

  if (room.players.length >= 2) {
    room.status = 'active';
  }

  const io = getIO();
  if (io) {
    io.to(roomId).emit('SC_PLAYER_JOINED_ROOM', {
      roomId: room.id,
      player,
      playerCount: room.players.length,
      status: room.status,
    });
    logger.info('Broadcast SC_PLAYER_JOINED_ROOM:', { roomId, playerName: trimmedName, playerCount: room.players.length });
  }

  return sendSuccess(res, { room, player }, 'Joined room successfully');
});

exports.getRoom = asyncHandler(async (req, res) => {
  const room = rooms[req.params.roomId];
  if (!room) {
    throw new NotFoundError('Room not found');
  }
  return sendSuccess(res, room);
});

exports.getRooms = () => rooms;
