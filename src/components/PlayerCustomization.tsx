import React, { useState, useEffect } from 'react';

interface PlayerCustomizationProps {
  onSelect: (character: Character) => void
  onClose: () => void
  currentCharacter?: Character
}

interface Character {
  id: string
  name: string
  color: string
  icon: string
  type: 'human' | 'animal' | 'robot' | 'fantasy'
  unlocked: boolean
}

const DEFAULT_CHARACTERS: Character[] = [
  {
    id: 'adventurer',
    name: 'Adventurer',
    color: '#FF3E4D',
    icon: '👤',
    type: 'human',
    unlocked: true,
  },
  {
    id: 'ninja',
    name: 'Ninja',
    color: '#000000',
    icon: '🥷',
    type: 'human',
    unlocked: true,
  },
  {
    id: 'robot',
    name: 'Robot',
    color: '#3E89FF',
    icon: '🤖',
    type: 'robot',
    unlocked: true,
  },
  {
    id: 'alien',
    name: 'Alien',
    color: '#65FF3E',
    icon: '👽',
    type: 'fantasy',
    unlocked: true,
  },
  {
    id: 'cat',
    name: 'Cat',
    color: '#FF8A3E',
    icon: '🐱',
    type: 'animal',
    unlocked: true,
  },
  {
    id: 'dog',
    name: 'Dog',
    color: '#FFD43E',
    icon: '🐶',
    type: 'animal',
    unlocked: true,
  },
  {
    id: 'wizard',
    name: 'Wizard',
    color: '#A43EFF',
    icon: '🧙',
    type: 'fantasy',
    unlocked: true,
  },
  {
    id: 'pirate',
    name: 'Pirate',
    color: '#FF3EFA',
    icon: '🏴‍☠️',
    type: 'human',
    unlocked: true,
  },
  {
    id: 'ghost',
    name: 'Ghost',
    color: '#ffffff',
    icon: '👻',
    type: 'fantasy',
    unlocked: true,
  },
  {
    id: 'knight',
    name: 'Knight',
    color: '#4a4a6a',
    icon: '🛡️',
    type: 'human',
    unlocked: true,
  },
  {
    id: 'dragon',
    name: 'Dragon',
    color: '#FF4757',
    icon: '🐲',
    type: 'fantasy',
    unlocked: true,
  },
  {
    id: 'unicorn',
    name: 'Unicorn',
    color: '#FFD700',
    icon: '🦄',
    type: 'fantasy',
    unlocked: true,
  },
]

const CharacterGrid: React.FC<{
  characters: Character[]
  selectedId: string
  onSelect: (character: Character) => void
}> = ({ characters, selectedId, onSelect }) => {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))',
        gap: '10px',
        maxWidth: '600px',
        margin: '0 auto',
      }}
    >
      {characters.map((character) => (
        <button
          key={character.id}
          onClick={() => onSelect(character)}
          disabled={!character.unlocked}
          style={{
            background: selectedId === character.id ? '#007bff' : '#2a2a4a',
            border: selectedId === character.id ? '2px solid #007bff' : '2px solid #4a4a6a',
            borderRadius: '8px',
            padding: '10px',
            cursor: character.unlocked ? 'pointer' : 'not-allowed',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '80px',
            color: '#fff',
            fontSize: '14px',
            opacity: character.unlocked ? 1 : 0.5,
          }}
          title={`${character.name} (${character.type})`}
        >
          <span style={{ fontSize: '24px', marginBottom: '5px' }}>{character.icon}</span>
          <span style={{ fontSize: '11px' }}>{character.name}</span>
        </button>
      ))}
    </div>
  )
}

const ColorPicker: React.FC<{
  value: string
  onChange: (color: string) => void
}> = ({ value, onChange }) => {
  const colors = [
    '#FF3E4D', '#FF8A3E', '#FFD43E', '#65FF3E', '#3EFFF0',
    '#3E89FF', '#A43EFF', '#FF3EFA', '#ffffff', '#000000'
  ]

  return (
    <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap', justifyContent: 'center' }}>
      {colors.map((color) => (
        <button
          key={color}
          onClick={() => onChange(color)}
          style={{
            width: '28px',
            height: '28px',
            background: color,
            border: value === color ? '2px solid #fff' : '2px solid transparent',
            borderRadius: '50%',
            cursor: 'pointer',
            boxShadow: value === color ? '0 0 0 2px #007bff' : 'none',
          }}
          title={color}
        />
      ))}
    </div>
  )
}

const PlayerCustomization: React.FC<PlayerCustomizationProps> = ({
  onSelect,
  onClose,
  currentCharacter,
}) => {
  const [selectedCharacter, setSelectedCharacter] = useState<Character>(
    currentCharacter || DEFAULT_CHARACTERS[0]
  )
  const [customColor, setCustomColor] = useState<string>(selectedCharacter.color)
  const [showColorPicker, setShowColorPicker] = useState(false)

  useEffect(() => {
    if (currentCharacter) {
      setSelectedCharacter(currentCharacter)
      setCustomColor(currentCharacter.color)
    }
  }, [currentCharacter])

  const handleSelect = () => {
    const characterWithColor = {
      ...selectedCharacter,
      color: customColor,
    }
    onSelect(characterWithColor)
    onClose()
  }

  const handleCharacterSelect = (character: Character) => {
    setSelectedCharacter(character)
    setCustomColor(character.color)
    setShowColorPicker(false)
  }

  const handleRandom = () => {
    const randomIndex = Math.floor(Math.random() * DEFAULT_CHARACTERS.length)
    const randomChar = DEFAULT_CHARACTERS[randomIndex]
    setSelectedCharacter(randomChar)
    setCustomColor(randomChar.color)
  }

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0, 0, 0, 0.95)',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 2000,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose()
        }
      }}
    >
      <div
        style={{
          background: '#16213e',
          padding: '20px',
          borderRadius: '10px',
          textAlign: 'center',
          width: '90%',
          maxWidth: '600px',
        }}
      >
        <h2 style={{ color: '#ffffff', marginBottom: '20px' }}>Choose Your Character</h2>

        {/* Character preview */}
        <div
          style={{
            background: '#1a1a2e',
            padding: '20px',
            borderRadius: '8px',
            marginBottom: '20px',
          }}
        >
          <div
            style={{
              fontSize: '48px',
              marginBottom: '10px',
            }}
          >
            {selectedCharacter.icon}
          </div>
          <div
            style={{
              color: customColor,
              fontSize: '20px',
              fontWeight: 'bold',
              marginBottom: '10px',
            }}
          >
            {selectedCharacter.name}
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: '15px',
            }}
          >
            <button
              onClick={() => setShowColorPicker(!showColorPicker)}
              style={{
                padding: '8px 16px',
                fontSize: '12px',
                background: '#3E89FF',
                color: '#fff',
                border: 'none',
                borderRadius: '5px',
                cursor: 'pointer',
              }}
            >
              {showColorPicker ? 'Hide' : 'Customize'} Color
            </button>
            <button
              onClick={handleRandom}
              style={{
                padding: '8px 16px',
                fontSize: '12px',
                background: '#A43EFF',
                color: '#fff',
                border: 'none',
                borderRadius: '5px',
                cursor: 'pointer',
              }}
            >
              Random
            </button>
          </div>

          {showColorPicker && (
            <div style={{ marginTop: '15px' }}>
              <ColorPicker value={customColor} onChange={setCustomColor} />
            </div>
          )}
        </div>

        {/* Character grid */}
        <div style={{ marginBottom: '20px' }}>
          <h3 style={{ color: '#aaaaaa', marginBottom: '10px' }}>Select Character</h3>
          <CharacterGrid
            characters={DEFAULT_CHARACTERS}
            selectedId={selectedCharacter.id}
            onSelect={handleCharacterSelect}
          />
        </div>

        {/* Filter by type */}
        <div style={{ marginBottom: '20px' }}>
          <h3 style={{ color: '#aaaaaa', marginBottom: '10px' }}>Filter by Type</h3>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
            {['all', 'human', 'animal', 'robot', 'fantasy'].map((type) => (
              <button
                key={type}
                onClick={() => {
                  // Filter logic would go here
                  // For now, just show all
                }}
                style={{
                  padding: '5px 10px',
                  fontSize: '12px',
                  background: '#2a2a4a',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '5px',
                  cursor: 'pointer',
                }}
              >
                {type.charAt(0).toUpperCase() + type.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {/* Action buttons */}
        <div style={{ display: 'flex', justifyContent: 'center', gap: '10px' }}>
          <button
            onClick={handleSelect}
            style={{
              padding: '12px 24px',
              fontSize: '16px',
              background: '#007bff',
              color: '#fff',
              border: 'none',
              borderRadius: '5px',
              cursor: 'pointer',
            }}
          >
            Select Character
          </button>
          <button
            onClick={onClose}
            style={{
              padding: '12px 24px',
              fontSize: '16px',
              background: '#6c757d',
              color: '#fff',
              border: 'none',
              borderRadius: '5px',
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

export default React.memo(PlayerCustomization)
export type { Character }
