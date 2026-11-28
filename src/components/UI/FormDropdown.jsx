import React, { useState, useRef, useEffect, useMemo } from 'react';
import { ChevronDown, Check, Search, X } from 'lucide-react';

/**
 * Enterprise Form Dropdown / Select Component
 * - Single custom chevron (no native double-arrow glitches)
 * - Custom themed menu with border radius, subtle shadows, and zero clipping
 * - Optional inline search for long lists (e.g. State / UT)
 * - Full keyboard navigation (Arrow keys, Enter, Escape, Space)
 * - Accessible and theme-aware (supports both dark and light modes)
 */
export const FormDropdown = ({
  options = [],
  value = '',
  onChange,
  placeholder = 'Select an option...',
  searchable = false,
  searchPlaceholder = 'Search...',
  required = false,
  disabled = false,
  ariaLabel = 'Select option',
  id,
  name,
  className = '',
  style = {}
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const searchInputRef = useRef(null);
  const listRef = useRef(null);

  // Normalize options to { value, label, subLabel }
  const normalizedOptions = useMemo(() => {
    return (options || []).map(opt => {
      if (typeof opt === 'string') {
        return { value: opt, label: opt };
      }
      return {
        value: opt.value !== undefined ? opt.value : opt.label,
        label: opt.label !== undefined ? opt.label : opt.value,
        subLabel: opt.subLabel || ''
      };
    });
  }, [options]);

  // Current selected option
  const selectedOption = useMemo(() => {
    if (value === undefined || value === null || value === '') return null;
    return normalizedOptions.find(opt => 
      String(opt.value).trim().toLowerCase() === String(value).trim().toLowerCase()
    ) || null;
  }, [value, normalizedOptions]);

  // Filter options based on search query
  const filteredOptions = useMemo(() => {
    if (!searchable || !searchTerm.trim()) return normalizedOptions;
    const term = searchTerm.trim().toLowerCase();
    return normalizedOptions.filter(opt => 
      String(opt.label).toLowerCase().includes(term) ||
      String(opt.value).toLowerCase().includes(term) ||
      (opt.subLabel && String(opt.subLabel).toLowerCase().includes(term))
    );
  }, [normalizedOptions, searchable, searchTerm]);

  // Click outside to close
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        setSearchTerm('');
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Auto-focus search input when opened
  useEffect(() => {
    if (isOpen && searchable && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isOpen, searchable]);

  // Reset highlight index when opening or filtering
  useEffect(() => {
    if (isOpen) {
      if (selectedOption) {
        const idx = filteredOptions.findIndex(o => o.value === selectedOption.value);
        setHighlightedIndex(idx >= 0 ? idx : 0);
      } else {
        setHighlightedIndex(0);
      }
    } else {
      setHighlightedIndex(-1);
    }
  }, [isOpen, filteredOptions, selectedOption]);

  // Scroll highlighted item into view
  useEffect(() => {
    if (isOpen && highlightedIndex >= 0 && listRef.current) {
      const items = listRef.current.querySelectorAll('.form-dropdown-option');
      const item = items[highlightedIndex];
      if (item && item.scrollIntoView) {
        item.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [highlightedIndex, isOpen]);

  const handleSelect = (option) => {
    if (disabled) return;
    onChange && onChange(option ? option.value : '');
    setIsOpen(false);
    setSearchTerm('');
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (disabled) return;

    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex(prev => (prev < filteredOptions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex(prev => (prev > 0 ? prev - 1 : filteredOptions.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        handleSelect(filteredOptions[highlightedIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
      setSearchTerm('');
      triggerRef.current?.focus();
    } else if (e.key === 'Tab') {
      setIsOpen(false);
      setSearchTerm('');
    }
  };

  return (
    <div
      ref={containerRef}
      className={`form-dropdown-container ${className}`}
      style={{
        position: 'relative',
        width: '100%',
        ...style
      }}
      onKeyDown={handleKeyDown}
    >
      {/* Hidden input for standard form submission / accessibility */}
      <input
        type="hidden"
        name={name}
        id={id}
        value={value || ''}
        required={required}
      />

      {/* Dropdown Trigger Box */}
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => {
          if (!disabled) {
            setIsOpen(prev => !prev);
            if (isOpen) setSearchTerm('');
          }
        }}
        className="form-dropdown-trigger"
        style={{
          width: '100%',
          height: style?.height || '38px',
          padding: '0 0.85rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          backgroundColor: 'var(--bg-input, #22282E)',
          color: selectedOption ? 'var(--text-primary, #F2F2EF)' : 'var(--text-muted, #89939D)',
          border: `1px solid ${isOpen ? 'var(--border-focus, #E58B2A)' : 'var(--border-color, #414950)'}`,
          borderRadius: 'var(--radius-md, 8px)',
          fontSize: style?.fontSize || '0.875rem',
          fontWeight: selectedOption ? '600' : '400',
          fontFamily: 'inherit',
          cursor: disabled ? 'not-allowed' : 'pointer',
          outline: 'none',
          boxShadow: isOpen ? '0 0 0 3px var(--accent-glow, rgba(229, 139, 42, 0.24))' : 'none',
          transition: 'border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease',
          opacity: disabled ? 0.6 : 1,
          textAlign: 'left'
        }}
      >
        <span
          style={{
            flex: 1,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>

        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            color: isOpen ? 'var(--accent-primary, #E58B2A)' : 'var(--text-muted, #89939D)',
            transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), color 0.15s ease',
            flexShrink: 0
          }}
        >
          <ChevronDown size={16} />
        </span>
      </button>

      {/* Floating Menu */}
      {isOpen && !disabled && (
        <div
          className="form-dropdown-menu"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            width: '100%',
            backgroundColor: 'var(--bg-card-solid, #292F35)',
            border: '1px solid var(--border-strong, #56606A)',
            borderRadius: 'var(--radius-md, 8px)',
            boxShadow: '0 12px 28px -4px rgba(0, 0, 0, 0.55), 0 4px 10px -2px rgba(0, 0, 0, 0.35)',
            zIndex: 1050,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            animation: 'fadeIn 0.15s ease-out'
          }}
        >
          {/* Optional Search Bar for long lists (e.g. State / UT) */}
          {searchable && (
            <div
              style={{
                padding: '6px 8px',
                borderBottom: '1px solid var(--border-color, #414950)',
                backgroundColor: 'var(--bg-table-head, #22282E)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Search size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={searchPlaceholder}
                style={{
                  width: '100%',
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  color: 'var(--text-primary)',
                  fontSize: '0.82rem',
                  padding: '2px 0',
                  fontFamily: 'inherit'
                }}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    padding: '2px',
                    display: 'flex',
                    alignItems: 'center'
                  }}
                  title="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          )}

          {/* Options List */}
          <div
            ref={listRef}
            role="listbox"
            style={{
              maxHeight: '230px',
              overflowY: 'auto',
              padding: '4px 0'
            }}
          >
            {/* Optional None / Default option if not required */}
            {!required && !searchTerm && (
              <div
                role="option"
                aria-selected={!selectedOption}
                onClick={() => handleSelect(null)}
                className="form-dropdown-option"
                style={{
                  padding: '0.45rem 0.85rem',
                  fontSize: '0.82rem',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  fontStyle: 'italic',
                  backgroundColor: !selectedOption ? 'var(--bg-subtle)' : 'transparent',
                  transition: 'background-color 0.12s ease'
                }}
              >
                {placeholder}
              </div>
            )}

            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt, idx) => {
                const isSelected = selectedOption && selectedOption.value === opt.value;
                const isHighlighted = idx === highlightedIndex;

                return (
                  <div
                    key={`${opt.value}-${idx}`}
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => handleSelect(opt)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    className="form-dropdown-option"
                    style={{
                      padding: '0.52rem 0.85rem',
                      fontSize: '0.85rem',
                      fontWeight: isSelected ? '700' : '500',
                      color: isSelected 
                        ? 'var(--accent-text, #F5B95C)' 
                        : (isHighlighted ? 'var(--text-primary, #F2F2EF)' : 'var(--text-primary, #F2F2EF)'),
                      backgroundColor: isHighlighted
                        ? 'var(--bg-subtle-hover, rgba(245, 185, 92, 0.18))'
                        : (isSelected ? 'var(--bg-subtle, rgba(229, 139, 42, 0.12))' : 'transparent'),
                      borderLeft: isSelected 
                        ? '3px solid var(--accent-primary, #E58B2A)' 
                        : (isHighlighted ? '3px solid var(--accent-secondary, #F5B95C)' : '3px solid transparent'),
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      transition: 'background-color 0.12s ease, color 0.12s ease'
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {opt.label}
                      </div>
                      {opt.subLabel && (
                        <div
                          style={{
                            fontSize: '0.72rem',
                            color: 'var(--text-muted)',
                            marginTop: '1px'
                          }}
                        >
                          {opt.subLabel}
                        </div>
                      )}
                    </div>

                    {isSelected && (
                      <Check
                        size={15}
                        style={{
                          color: 'var(--accent-primary, #E58B2A)',
                          flexShrink: 0
                        }}
                      />
                    )}
                  </div>
                );
              })
            ) : (
              <div
                style={{
                  padding: '0.75rem',
                  textAlign: 'center',
                  fontSize: '0.8rem',
                  color: 'var(--text-muted)'
                }}
              >
                No matching options found
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
