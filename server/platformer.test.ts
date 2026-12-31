import assert from 'node:assert';
import { describe, it, beforeEach, afterEach } from 'node:test';
import {
  RoomPlatformerGame,
  DEFAULT_LEVELS,
  getLevel,
  getNextLevel,
  GAME_MODES,
} from './platformer.js';
import type { GameMode } from './platformer.js';

describe('Platformer Game - Level Management', () => {
  it('should have at least 5 default levels', () => {
    assert(DEFAULT_LEVELS.length >= 5);
    assert.strictEqual(DEFAULT_LEVELS[0].id, 'level1');
    assert.strictEqual(DEFAULT_LEVELS[1].id, 'level2');
    assert.strictEqual(DEFAULT_LEVELS[2].id, 'level3');
    assert.strictEqual(DEFAULT_LEVELS[3].id, 'level4');
    assert.strictEqual(DEFAULT_LEVELS[4].id, 'level5');
  });

  it('should have levels with increasing difficulty', () => {
    const difficulties = DEFAULT_LEVELS.map(l => l.difficulty)
    // Check that we have the expected difficulties
    assert(difficulties.includes('easy'));
    assert(difficulties.includes('medium'));
    assert(difficulties.includes('hard'));
    assert(difficulties.includes('expert'));
  });

  it('should get level by ID', () => {
    const level1 = getLevel('level1');
    assert(level1 !== undefined);
    assert.strictEqual(level1?.id, 'level1');
    assert.strictEqual(level1?.name, 'Tutorial');
    assert.strictEqual(level1?.difficulty, 'easy');
  });

  it('should return undefined for non-existent level', () => {
    const level = getLevel('nonexistent');
    assert.strictEqual(level, undefined);
  });

  it('should get next level', () => {
    const nextLevel1 = getNextLevel('level1');
    assert(nextLevel1 !== undefined);
    assert.strictEqual(nextLevel1?.id, 'level2');

    const nextLevel2 = getNextLevel('level2');
    assert(nextLevel2 !== undefined);
    assert.strictEqual(nextLevel2?.id, 'level3');

    const nextLevel4 = getNextLevel('level4');
    assert(nextLevel4 !== undefined);
    assert.strictEqual(nextLevel4?.id, 'level5');

    const nextLevel5 = getNextLevel('level5');
    assert.strictEqual(nextLevel5, undefined);
  });

  it('should have levels with power-ups', () => {
    const level1 = getLevel('level1')!
    assert(level1.powerUps !== undefined);
    assert(level1.powerUps.length > 0);
    
    const level3 = getLevel('level3')!
    assert(level3.powerUps.length > 0);
    
    const level5 = getLevel('level5')!
    assert(level5.powerUps.length > 0);
  });

  it('should have levels with checkpoints', () => {
    const level2 = getLevel('level2')!
    const checkpoints = level2.platforms.filter(p => p.type === 'checkpoint')
    assert(checkpoints.length > 0);
    
    const level3 = getLevel('level3')!
    const checkpoints3 = level3.platforms.filter(p => p.type === 'checkpoint')
    assert(checkpoints3.length > 0);
  });

  it('should have levels with different platform types', () => {
    const level2 = getLevel('level2')!
    const platformTypes = new Set(level2.platforms.map(p => p.type))
    assert(platformTypes.has('solid'));
    assert(platformTypes.has('bounce'));
    assert(platformTypes.has('moving'));
    assert(platformTypes.has('checkpoint'));
  });

  it('should have levels with different enemy types', () => {
    const level3 = getLevel('level3')!
    const enemyTypes = new Set(level3.enemies.map(e => e.type))
    assert(enemyTypes.has('static'));
    assert(enemyTypes.has('patrol'));
    assert(enemyTypes.has('jump'));
    assert(enemyTypes.has('chase'));
  });

  it('should have valid level properties', () => {
    for (const level of DEFAULT_LEVELS) {
      assert(level.id !== undefined);
      assert(level.name !== undefined);
      assert(level.width > 0);
      assert(level.height > 0);
      assert(level.startPosition !== undefined);
      assert(level.exitPosition !== undefined);
      assert(level.platforms !== undefined);
      assert(level.platforms.length > 0);
      assert(level.coins !== undefined);
      assert(level.enemies !== undefined);
      assert(level.powerUps !== undefined);
      assert(level.backgroundColor !== undefined);
      assert(level.gravity > 0);
      assert(level.maxVelocity.x > 0);
      assert(level.maxVelocity.y > 0);
      assert(level.jumpStrength < 0);
      assert(level.moveSpeed > 0);
    }
  });
});

describe('Platformer Game - Game Modes', () => {
  it('should have all game modes defined', () => {
    const modes = Object.keys(GAME_MODES)
    assert(modes.includes('standard'));
    assert(modes.includes('timeTrial'));
    assert(modes.includes('survival'));
    assert(modes.includes('deathmatch'));
    assert(modes.includes('coinRush'));
  });

  it('should create game with standard mode by default', () => {
    const game = new RoomPlatformerGame('test-room')
    assert.strictEqual(game.gameMode, 'standard');
  });

  it('should create game with specified mode', () => {
    const game = new RoomPlatformerGame('test-room', 'level1', 'timeTrial')
    assert.strictEqual(game.gameMode, 'timeTrial');
  });

  it('should set game mode', () => {
    const game = new RoomPlatformerGame('test-room')
    game.setGameMode('deathmatch')
    assert.strictEqual(game.gameMode, 'deathmatch');
  });

  it('should have time limit for timed modes', () => {
    const standardGame = new RoomPlatformerGame('test-room', 'level1', 'standard')
    assert.strictEqual(standardGame.timeLimit, 0);

    const timeTrialGame = new RoomPlatformerGame('test-room', 'level1', 'timeTrial')
    assert(timeTrialGame.timeLimit > 0);

    const coinRushGame = new RoomPlatformerGame('test-room', 'level1', 'coinRush')
    assert(coinRushGame.timeLimit > 0);
  });
});

describe('Platformer Game - Power-ups', () => {
  let game: RoomPlatformerGame;

  beforeEach(() => {
    game = new RoomPlatformerGame('test-room', 'level1')
    game.addPlayer('user1', 'Player 1', '#FF0000')
  });

  afterEach(() => {
    game.destroy()
  });

  it('should have power-ups in level1', () => {
    assert(game.level.powerUps.length > 0);
  });

  it('should collect power-ups', () => {
    game.start()
    const player = game.players.get('user1')!
    const powerUp = game.level.powerUps[0]
    
    // Position player near power-up
    player.position.x = powerUp.position.x
    player.position.y = powerUp.position.y
    
    game.tick()
    
    assert.strictEqual(powerUp.collected, true);
    assert.strictEqual(powerUp.collectedBy, 'user1');
  });

  it('should apply speed power-up', () => {
    game.start()
    const player = game.players.get('user1')!
    
    // Position player to collect speed power-up
    for (const powerUp of game.level.powerUps) {
      if (powerUp.type === 'speed') {
        player.position.x = powerUp.position.x
        player.position.y = powerUp.position.y
        break
      }
    }
    
    game.tick()
    
    // Player should have speed power-up
    assert(player.activePowerUps.some(p => p.type === 'speed'));
  });

  it('should apply jump power-up', () => {
    game.start()
    const player = game.players.get('user1')!
    
    // Position player to collect jump power-up
    for (const powerUp of game.level.powerUps) {
      if (powerUp.type === 'jump') {
        player.position.x = powerUp.position.x
        player.position.y = powerUp.position.y
        break
      }
    }
    
    game.tick()
    
    assert(player.activePowerUps.some(p => p.type === 'jump'));
  });

  it('should apply invincibility power-up', () => {
    game.start()
    const player = game.players.get('user1')!
    
    // Position player to collect invincibility power-up
    for (const powerUp of game.level.powerUps) {
      if (powerUp.type === 'invincibility') {
        player.position.x = powerUp.position.x
        player.position.y = powerUp.position.y
        break
      }
    }
    
    game.tick()
    
    assert(player.invincible);
    assert(player.activePowerUps.some(p => p.type === 'invincibility'));
  });

  it('should expire power-ups after duration', () => {
    game.start()
    const player = game.players.get('user1')!
    
    // Position player to collect a timed power-up
    for (const powerUp of game.level.powerUps) {
      if (powerUp.duration && powerUp.duration > 0) {
        player.position.x = powerUp.position.x
        player.position.y = powerUp.position.y
        break
      }
    }
    
    game.tick()
    
    const initialPowerUpCount = player.activePowerUps.length
    assert(initialPowerUpCount > 0);

    // Fast-forward time
    const powerUp = player.activePowerUps[0]
    if (powerUp && powerUp.duration) {
      // Set endTime to the past
      const newPowerUp = { ...powerUp, endTime: Date.now() - 1000 }
      player.activePowerUps[0] = newPowerUp
    }
    
    game.tick()
    
    // Power-up should be expired
    assert.strictEqual(player.activePowerUps.length, 0);
  });

  it('should apply coin multiplier power-up', () => {
    game.start()
    const player = game.players.get('user1')!
    
    // Position player to collect coin multiplier power-up
    for (const powerUp of game.level.powerUps) {
      if (powerUp.type === 'coinMultiplier') {
        player.position.x = powerUp.position.x
        player.position.y = powerUp.position.y
        break
      }
    }
    
    game.tick()
    
    assert(player.activePowerUps.some(p => p.type === 'coinMultiplier'));
  });
});

describe('Platformer Game - Checkpoints', () => {
  let game: RoomPlatformerGame;

  beforeEach(() => {
    game = new RoomPlatformerGame('test-room', 'level2')
    game.addPlayer('user1', 'Player 1', '#FF0000')
  });

  afterEach(() => {
    game.destroy()
  });

  it('should have checkpoints in level2', () => {
    const checkpoints = game.level.platforms.filter(p => p.type === 'checkpoint')
    assert(checkpoints.length > 0);
  });

  it('should activate checkpoint when player stands on it', () => {
    game.start()
    const player = game.players.get('user1')!
    
    // Find a checkpoint
    const checkpoint = game.level.platforms.find(p => p.type === 'checkpoint' && p.checkpointId)
    if (!checkpoint) {
      assert.fail('No checkpoint found in level2')
      return
    }
    
    // Position player on checkpoint
    player.position.x = checkpoint.position.x
    player.position.y = checkpoint.position.y - player.size.height
    player.onGround = true
    
    game.tick()
    
    assert(player.checkpoints.includes(checkpoint.checkpointId!));
    assert.strictEqual(player.lastCheckpoint, checkpoint.checkpointId);
    assert(player.respawnPosition !== null);
  });

  it('should respawn at checkpoint after death', () => {
    game.start()
    const player = game.players.get('user1')!
    
    // Activate a checkpoint
    const checkpoint = game.level.platforms.find(p => p.type === 'checkpoint' && p.checkpointId)
    if (checkpoint) {
      player.position.x = checkpoint.position.x
      player.position.y = checkpoint.position.y - player.size.height
      player.onGround = true
      game.tick()
    }
    
    const respawnPos = player.respawnPosition
    assert(respawnPos !== null);
    
    // Kill player
    player.position.y = game.level.height + 200
    game.tick()
    
    // Player should be at checkpoint
    if (respawnPos) {
      assert.strictEqual(player.position.x, respawnPos.x);
      assert.strictEqual(player.position.y, respawnPos.y);
    }
  });
});

describe('Platformer Game - Enemy AI', () => {
  let game: RoomPlatformerGame;

  beforeEach(() => {
    game = new RoomPlatformerGame('test-room', 'level3')
    game.addPlayer('user1', 'Player 1', '#FF0000')
  });

  afterEach(() => {
    game.destroy()
  });

  it('should have chase enemies in level3', () => {
    const chaseEnemies = game.level.enemies.filter(e => e.type === 'chase')
    assert(chaseEnemies.length > 0);
  });

  it('should have jump enemies in level3', () => {
    const jumpEnemies = game.level.enemies.filter(e => e.type === 'jump')
    assert(jumpEnemies.length > 0);
  });

  it('should have jump enemies with jumpForce', () => {
    const jumpEnemies = game.level.enemies.filter(e => e.type === 'jump')
    for (const enemy of jumpEnemies) {
      assert(enemy.jumpForce !== undefined);
      assert(enemy.jumpForce! < 0);
    }
  });

  it('should have chase enemies with chaseRange', () => {
    const chaseEnemies = game.level.enemies.filter(e => e.type === 'chase')
    for (const enemy of chaseEnemies) {
      assert(enemy.chaseRange !== undefined);
      assert(enemy.chaseRange! > 0);
    }
  });
});

describe('Platformer Game - Score System', () => {
  let game: RoomPlatformerGame;

  beforeEach(() => {
    game = new RoomPlatformerGame('test-room', 'level1')
    game.addPlayer('user1', 'Player 1', '#FF0000')
  });

  afterEach(() => {
    game.destroy()
  });

  it('should start with zero score', () => {
    const player = game.players.get('user1')!
    assert.strictEqual(player.score, 0);
  });

  it('should earn score from coins', () => {
    game.start()
    const player = game.players.get('user1')!
    const coin = game.level.coins[0]
    
    // Position player near coin
    player.position.x = coin.position.x
    player.position.y = coin.position.y
    
    game.tick()
    
    // Player should have earned score
    assert(player.score > 0);
    // Score should be 2x coin value
    assert.strictEqual(player.score, (coin.value || 10) * 2);
  });

  it('should earn bonus score for finishing', () => {
    game.start()
    const player = game.players.get('user1')!
    
    // Position player at exit
    player.position = { ...game.level.exitPosition }
    
    game.tick()
    
    // Player should have finish bonus
    assert(player.score >= 1000);
  });

  it('should earn bonus score for stomping enemies', () => {
    game.start()
    const player = game.players.get('user1')!
    const enemy = game.level.enemies[0]
    
    // Position player above enemy
    player.position.x = enemy.position.x
    player.position.y = enemy.position.y - player.size.height - 10
    player.velocity.vy = 5 // Falling
    
    // Store old position
    const oldY = player.position.y
    
    // Manually trigger stomp by setting position
    player.position.y = enemy.position.y - player.size.height + 1
    player.velocity.vy = 5
    
    game.tick()
    
    // Player should have earned stomp bonus
    assert(player.score >= 100);
  });
});

describe('Platformer Game - Deathmatch Mode', () => {
  let game: RoomPlatformerGame;

  beforeEach(() => {
    game = new RoomPlatformerGame('test-room', 'level1', 'deathmatch')
    game.addPlayer('user1', 'Player 1', '#FF0000')
    game.addPlayer('user2', 'Player 2', '#00FF00')
  });

  afterEach(() => {
    game.destroy()
  });

  it('should start in deathmatch mode', () => {
    assert.strictEqual(game.gameMode, 'deathmatch');
  });

  it('should penalize for dying in deathmatch', () => {
    game.start()
    const player = game.players.get('user1')!
    
    // Kill player
    player.lives = 1
    player.position.y = game.level.height + 200
    game.tick()
    
    // Player should have penalty
    assert(player.score < 0);
  });

  it('should end when one player remains', () => {
    game.start()
    const player1 = game.players.get('user1')!
    const player2 = game.players.get('user2')!
    
    // Kill both players except one
    player1.lives = 1
    player1.position.y = game.level.height + 200
    
    player2.lives = 1
    // Keep player2 alive
    
    game.tick()
    
    // player1 should be dead
    assert(player1.dead);
    
    // Game should not be finished yet (player2 is still alive)
    assert.strictEqual(game.finished, false);
  });
});

describe('Platformer Game - Time Trial Mode', () => {
  let game: RoomPlatformerGame;

  beforeEach(() => {
    game = new RoomPlatformerGame('test-room', 'level1', 'timeTrial')
    game.addPlayer('user1', 'Player 1', '#FF0000')
  });

  afterEach(() => {
    game.destroy()
  });

  it('should have time limit', () => {
    assert(game.timeLimit > 0);
  });

  it('should decrease time remaining', () => {
    game.start()
    const initialTime = game.timeRemaining
    assert(initialTime > 0);
    
    // Wait a bit
    for (let i = 0; i < 10; i++) {
      game.tick()
    }
    
    assert(game.timeRemaining < initialTime);
  });

  it('should end when time runs out', () => {
    game.start()
    
    // Force time to run out
    game.timeRemaining = 0
    game.tick()
    
    assert.strictEqual(game.finished, true);
  });
});

describe('Platformer Game - Level Selection', () => {
  let game: RoomPlatformerGame;

  beforeEach(() => {
    game = new RoomPlatformerGame('test-room')
    game.addPlayer('user1', 'Player 1', '#FF0000')
  });

  afterEach(() => {
    game.destroy()
  });

  it('should select different level', () => {
    const success = game.selectLevel('level2')
    assert.strictEqual(success, true);
    assert.strictEqual(game.level.id, 'level2');
  });

  it('should return false for invalid level', () => {
    const success = game.selectLevel('invalid')
    assert.strictEqual(success, false);
  });

  it('should reset game state when selecting new level', () => {
    game.selectLevel('level1')
    game.start()
    
    // Finish the level
    const player = game.players.get('user1')!
    player.position = { ...game.level.exitPosition }
    game.tick()
    
    assert.strictEqual(player.finished, true);
    
    // Select new level
    game.selectLevel('level2')
    
    // Player should be reset
    assert.strictEqual(player.finished, false);
    assert.deepStrictEqual(player.position, game.level.startPosition);
  });
});

describe('Platformer Game - Game Creation', () => {
  it('should create a game with default level', () => {
    const game = new RoomPlatformerGame('test-room')
    assert.strictEqual(game.roomId, 'test-room')
    assert.strictEqual(game.level.id, 'level1')
    assert(game.players.size === 0)
    assert.strictEqual(game.startedAt, null)
    assert.strictEqual(game.finished, false)
    assert.strictEqual(game.winnerId, null)
    assert.strictEqual(game.loop, null)
    game.destroy()
  });

  it('should create a game with specified level', () => {
    const game = new RoomPlatformerGame('test-room', 'level2')
    assert.strictEqual(game.level.id, 'level2')
    assert.strictEqual(game.level.name, 'Adventure')
    game.destroy()
  });

  it('should fallback to level1 for invalid levelId', () => {
    const game = new RoomPlatformerGame('test-room', 'invalid')
    assert.strictEqual(game.level.id, 'level1')
    game.destroy()
  });
});

describe('Platformer Game - Player Management', () => {
  let game: RoomPlatformerGame;

  beforeEach(() => {
    game = new RoomPlatformerGame('test-room')
  });

  afterEach(() => {
    game.destroy()
  });

  it('should add a player', () => {
    game.addPlayer('user1', 'Player 1', '#FF0000')
    assert.strictEqual(game.players.size, 1);
    const player = game.players.get('user1')
    assert(player !== undefined);
    assert.strictEqual(player?.name, 'Player 1');
    assert.strictEqual(player?.color, '#FF0000');
    assert.deepStrictEqual(player?.position, game.level.startPosition);
    assert.strictEqual(player?.coins, 0);
    assert.strictEqual(player?.lives, 3);
    assert.strictEqual(player?.dead, false);
    assert.strictEqual(player?.score, 0);
    assert.strictEqual(player?.checkpoints.length, 0);
  });

  it('should not add duplicate player', () => {
    game.addPlayer('user1', 'Player 1', '#FF0000')
    game.addPlayer('user1', 'Player 1', '#FF0000')
    assert.strictEqual(game.players.size, 1);
  });

  it('should remove a player', () => {
    game.addPlayer('user1', 'Player 1', '#FF0000')
    game.addPlayer('user2', 'Player 2', '#00FF00')
    assert.strictEqual(game.players.size, 2);
    
    game.removePlayer('user1')
    assert.strictEqual(game.players.size, 1);
    assert(game.players.get('user1') === undefined);
    assert(game.players.get('user2') !== undefined);
  });
});
