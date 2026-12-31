import assert from 'node:assert';
import { describe, it, beforeEach, afterEach } from 'node:test';
import {
  RoomPlatformerGame,
  DEFAULT_LEVELS,
  getLevel,
  getNextLevel,
} from './platformer.js';

describe('Platformer Game - Level Management', () => {
  it('should have at least 3 default levels', () => {
    assert.strictEqual(DEFAULT_LEVELS.length, 3);
    assert(DEFAULT_LEVELS[0].id === 'level1');
    assert(DEFAULT_LEVELS[1].id === 'level2');
    assert(DEFAULT_LEVELS[2].id === 'level3');
  });

  it('should get level by ID', () => {
    const level1 = getLevel('level1');
    assert(level1 !== undefined);
    assert.strictEqual(level1?.id, 'level1');
    assert.strictEqual(level1?.name, 'Tutorial');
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

    const nextLevel3 = getNextLevel('level3');
    assert.strictEqual(nextLevel3, undefined);
  });

  it('should return undefined for non-existent current level', () => {
    const nextLevel = getNextLevel('nonexistent');
    assert.strictEqual(nextLevel, undefined);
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
      assert(level.backgroundColor !== undefined);
      assert(level.gravity > 0);
      assert(level.maxVelocity.x > 0);
      assert(level.maxVelocity.y > 0);
      assert(level.jumpStrength < 0); // Negative because it's upwards
      assert(level.moveSpeed > 0);
    }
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
  });

  it('should create a game with specified level', () => {
    const game = new RoomPlatformerGame('test-room', 'level2')
    assert.strictEqual(game.level.id, 'level2')
    assert.strictEqual(game.level.name, 'Adventure')
  });

  it('should fallback to level1 for invalid levelId', () => {
    const game = new RoomPlatformerGame('test-room', 'invalid')
    assert.strictEqual(game.level.id, 'level1')
  });
});

describe('Platformer Game - Player Management', () => {
  let game: RoomPlatformerGame;

  beforeEach(() => {
    game = new RoomPlatformerGame('test-room')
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

  it('should assign unique colors to players', () => {
    const colors = ['#FF0000', '#00FF00', '#0000FF']
    for (let i = 0; i < colors.length; i++) {
      game.addPlayer(`user${i}`, `Player ${i}`, colors[i])
    }
    assert.strictEqual(game.players.size, 3);
  });
});

describe('Platformer Game - Game Lifecycle', () => {
  let game: RoomPlatformerGame;

  beforeEach(() => {
    game = new RoomPlatformerGame('test-room')
    game.addPlayer('user1', 'Player 1', '#FF0000')
  });

  afterEach(() => {
    game.destroy()
  });

  it('should start the game', () => {
    game.start()
    assert(game.startedAt !== null);
    assert.strictEqual(game.finished, false);
    assert.strictEqual(game.winnerId, null);
    assert(game.loop !== null);
  });

  it('should not start without players', () => {
    const emptyGame = new RoomPlatformerGame('test-room')
    emptyGame.start()
    assert.strictEqual(emptyGame.startedAt, null);
    assert.strictEqual(emptyGame.loop, null);
  });

  it('should reset player positions on start', () => {
    const player = game.players.get('user1')!
    player.position = { x: 100, y: 100 }
    
    game.start()
    const updatedPlayer = game.players.get('user1')!
    assert.deepStrictEqual(updatedPlayer.position, game.level.startPosition);
    assert.strictEqual(updatedPlayer.velocity.vx, 0);
    assert.strictEqual(updatedPlayer.velocity.vy, 0);
  });

  it('should handle input', () => {
    game.start()
    game.setInput('user1', { left: true })
    const player = game.players.get('user1')!
    assert(player.velocity.vx < 0);
    assert.strictEqual(player.facingRight, false);

    game.setInput('user1', { right: true })
    assert(player.velocity.vx > 0);
    assert.strictEqual(player.facingRight, true);

    game.setInput('user1', {})
    // Velocity should start to decay
    assert(Math.abs(player.velocity.vx) > 0);
  });

  it('should handle jump input', () => {
    game.start()
    const player = game.players.get('user1')!
    player.onGround = true
    player.jumping = false
    
    game.setInput('user1', { jump: true })
    assert(player.velocity.vy < 0); // Negative because y increases downward
    assert.strictEqual(player.onGround, false);
    assert.strictEqual(player.jumping, true);
  });

  it('should not allow jump while in air', () => {
    game.start()
    const player = game.players.get('user1')!
    player.onGround = false
    player.jumping = false
    
    game.setInput('user1', { jump: true })
    assert.strictEqual(player.velocity.vy, 0);
    assert.strictEqual(player.jumping, false);
  });

  it('should apply gravity over time', () => {
    game.start()
    const player = game.players.get('user1')!
    const initialY = player.position.y
    
    // Let gravity act for a few ticks
    for (let i = 0; i < 10; i++) {
      game.tick()
    }
    
    // Player should have fallen
    const updatedPlayer = game.players.get('user1')!
    assert(updatedPlayer.position.y > initialY);
  });

  it('should detect collision with ground', () => {
    game.start()
    const player = game.players.get('user1')!
    
    // Position player above ground
    player.position.y = 100
    player.velocity.vy = 0
    
    // Let gravity pull player down
    for (let i = 0; i < 50; i++) {
      game.tick()
      if (player.onGround) break
    }
    
    // Player should be on ground
    assert.strictEqual(player.onGround, true);
    assert(player.position.y >= game.level.height - player.size.height - 20);
  });

  it('should collect coins', () => {
    game.start()
    game.addPlayer('user2', 'Player 2', '#00FF00')
    
    const player = game.players.get('user1')!
    const coin = game.level.coins[0]
    
    // Position player near coin
    player.position.x = coin.position.x
    player.position.y = coin.position.y
    
    game.tick()
    
    assert.strictEqual(coin.collected, true);
    assert.strictEqual(coin.collectedBy, 'user1');
    assert.strictEqual(player.coins, 1);
  });

  it('should lose life when falling out of bounds', () => {
    game.start()
    const player = game.players.get('user1')!
    
    // Position player below the level
    player.position.y = game.level.height + 200
    
    game.tick()
    
    assert.strictEqual(player.lives, 2);
    assert.deepStrictEqual(player.position, game.level.startPosition);
  });

  it('should die when lives reach zero', () => {
    game.start()
    const player = game.players.get('user1')!
    player.lives = 1
    
    // Position player below the level
    player.position.y = game.level.height + 200
    
    game.tick()
    
    assert.strictEqual(player.lives, 0);
    assert.strictEqual(player.dead, true);
  });

  it('should finish when reaching exit', () => {
    game.start()
    const player = game.players.get('user1')!
    
    // Position player at exit
    player.position = { ...game.level.exitPosition }
    
    game.tick()
    
    assert.strictEqual(player.finished, true);
    assert(player.finishTime !== null);
  });

  it('should end game when all players finish', () => {
    game.addPlayer('user2', 'Player 2', '#00FF00')
    game.start()
    
    const player1 = game.players.get('user1')!
    const player2 = game.players.get('user2')!
    
    // Position both players at exit
    player1.position = { ...game.level.exitPosition }
    player2.position = { ...game.level.exitPosition }
    
    game.tick()
    
    assert.strictEqual(game.finished, true);
    assert(game.winnerId !== null);
  });

  it('should advance to next level', () => {
    game.start()
    
    // Finish current level
    const player = game.players.get('user1')!
    player.position = { ...game.level.exitPosition }
    game.tick()
    
    const nextLevel = game.nextLevel()
    assert(nextLevel !== null);
    assert.strictEqual(nextLevel?.id, 'level2');
    assert.strictEqual(game.level.id, 'level2');
  });

  it('should return null when no more levels', () => {
    const level3Game = new RoomPlatformerGame('test-room', 'level3')
    level3Game.addPlayer('user1', 'Player 1', '#FF0000')
    level3Game.start()
    
    const player = level3Game.players.get('user1')!
    player.position = { ...level3Game.level.exitPosition }
    level3Game.tick()
    
    const nextLevel = level3Game.nextLevel()
    assert.strictEqual(nextLevel, null);
    
    level3Game.destroy()
  });

  it('should destroy game and cleanup', () => {
    game.start()
    assert(game.loop !== null);
    
    game.destroy()
    assert.strictEqual(game.loop, null);
  });
});

describe('Platformer Game - Level Properties', () => {
  it('should have different difficulty settings', () => {
    const level1 = getLevel('level1')!
    const level2 = getLevel('level2')!
    const level3 = getLevel('level3')!

    // Level 3 should be harder (higher gravity, faster movement)
    assert(level3.gravity >= level1.gravity);
    assert(level3.moveSpeed >= level1.moveSpeed);
  });

  it('should have more platforms in later levels', () => {
    const level1 = getLevel('level1')!
    const level2 = getLevel('level2')!
    const level3 = getLevel('level3')!

    assert(level2.platforms.length >= level1.platforms.length);
    assert(level3.platforms.length >= level2.platforms.length);
  });

  it('should have more coins in later levels', () => {
    const level1 = getLevel('level1')!
    const level2 = getLevel('level2')!
    const level3 = getLevel('level3')!

    assert(level2.coins.length >= level1.coins.length);
    assert(level3.coins.length >= level2.coins.length);
  });

  it('should have more enemies in later levels', () => {
    const level1 = getLevel('level1')!
    const level2 = getLevel('level2')!
    const level3 = getLevel('level3')!

    assert(level2.enemies.length >= level1.enemies.length);
    assert(level3.enemies.length >= level2.enemies.length);
  });
});
