import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Search, ChevronDown, X, Check } from 'lucide-react';

/**
 * High-performance, Accessible, Theme-aware Searchable Dropdown / Combobox
 * Designed to handle 1,000+ records with instant responsiveness.
 */
export const SearchableSelect = ({
  options = [],
  value = '',
  onChange,
  placeholder = 'Search or select...',
  disabled = false,
  required = false,
  clearable = true,
  allowCustom = true,
  icon: Icon,
  style = {},
  inputStyle = {},
  dropdownMaxHeight = '280px',
  renderOption,
  ariaLabel = 'Select option'
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  // Normalize options to standard structure
  const normalizedOptions = useMemo(() => {
    return (options || []).map(opt => {
      if (typeof opt === 'string') {
        return { value: opt, label: opt };
      }
      return {
        ...opt,
        value: opt.value !== undefined ? opt.value : (opt.customerNumber || opt.customerCode || opt.customerName || ''),
        label: opt.label !== undefined ? opt.label : (opt.customerName || opt.customerCode || opt.customerNumber || opt.value || '')
      };
    });
  }, [options]);

  // Current selected option object
  const selectedOption = useMemo(() => {
    if (!value) return null;
    return normalizedOptions.find(opt => 
      String(opt.value).trim().toLowerCase() === String(value).trim().toLowerCase() ||
      String(opt.label).trim().toLowerCase() === String(value).trim().toLowerCase()
    ) || null;
  }, [value, normalizedOptions]);

  // Keep search term in sync with selected value when dropdown is closed
  useEffect(() => {
    if (!isOpen) {
      setSearchTerm(selectedOption ? selectedOption.label : (value || ''));
    }
  }, [value, selectedOption, isOpen]);

  // Filter options based on search term
  const filteredOptions = useMemo(() => {
    const term = (searchTerm || '').trim().toLowerCase();
    if (!term) return normalizedOptions;

    return normalizedOptions.filter(opt => {
      const matchLabel = String(opt.label || '').toLowerCase().includes(term);
      const matchValue = String(opt.value || '').toLowerCase().includes(term);
      const matchSub = opt.subLabel ? String(opt.subLabel).toLowerCase().includes(term) : false;
      const matchGstin = opt.gstin || opt.gstNumber ? String(opt.gstin || opt.gstNumber).toLowerCase().includes(term) : false;
      const matchState = opt.state ? String(opt.state).toLowerCase().includes(term) : false;
      const matchCode = opt.customerCode ? String(opt.customerCode).toLowerCase().includes(term) : false;
      return matchLabel || matchValue || matchSub || matchGstin || matchState || matchCode;
    });
  }, [normalizedOptions, searchTerm]);

  // Sliced for snappy rendering (max 100 at a time)
  const visibleOptions = useMemo(() => {
    return filteredOptions.slice(0, 100);
  }, [filteredOptions]);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        // If allowCustom and user typed something without selecting
        if (allowCustom && searchTerm && (!selectedOption || selectedOption.label !== searchTerm)) {
          if (searchTerm !== value) {
            onChange && onChange(searchTerm, null);
          }
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, searchTerm, selectedOption, value, allowCustom, onChange]);

  const handleSelect = (option) => {
    if (!option) {
      setSearchTerm('');
      onChange && onChange('', null);
    } else {
      setSearchTerm(option.label);
      onChange && onChange(option.value, option);
    }
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const handleClear = (e) => {
    e.stopPropagation();
    setSearchTerm('');
    onChange && onChange('', null);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else {
        setHighlightedIndex(prev => 
          prev < visibleOptions.length - 1 ? prev + 1 : 0
        );
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else {
        setHighlightedIndex(prev => (prev > 0 ? prev - 1 : visibleOptions.length - 1));
      }
    } else if (e.key === 'Enter') {
      if (isOpen && highlightedIndex >= 0 && visibleOptions[highlightedIndex]) {
        e.preventDefault();
        handleSelect(visibleOptions[highlightedIndex]);
      } else if (isOpen && allowCustom && searchTerm) {
        e.preventDefault();
        // Check if there is an exact match in visibleOptions
        const exact = visibleOptions.find(o => 
          o.label.toLowerCase() === searchTerm.toLowerCase() || 
          o.value.toLowerCase() === searchTerm.toLowerCase()
        );
        if (exact) {
          handleSelect(exact);
        } else {
          onChange && onChange(searchTerm, null);
          setIsOpen(false);
        }
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div 
      ref={containerRef}
      className="searchable-select-container"
      style={{
        position: 'relative',
        width: '100%',
        ...style
      }}
    >
      {/* Input Trigger Field */}
      <div 
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          width: '100%'
        }}
      >
        {Icon && (
          <div 
            style={{
              position: 'absolute',
              left: '10px',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              pointerEvents: 'none'
            }}
          >
            <Icon size={16} />
          </div>
        )}

        <input
          ref={inputRef}
          type="text"
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            if (!isOpen) setIsOpen(true);
            setHighlightedIndex(0);
          }}
          onFocus={() => {
            if (!disabled) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          required={required && !value}
          aria-label={ariaLabel}
          aria-expanded={isOpen}
          className="input-field"
          style={{
            width: '100%',
            height: '38px',
            paddingLeft: Icon ? '34px' : '0.85rem',
            paddingRight: clearable && (value || searchTerm) ? '54px' : '32px',
            backgroundColor: 'var(--bg-input, #22282E)',
            borderColor: isOpen ? 'var(--border-focus, #E58B2A)' : 'var(--border-color, #414950)',
            color: 'var(--text-primary, #F2F2EF)',
            borderRadius: 'var(--radius-md, 6px)',
            fontSize: '0.88rem',
            outline: 'none',
            boxShadow: isOpen ? '0 0 0 2px var(--accent-glow, rgba(229, 139, 42, 0.24))' : 'none',
            transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
            ...inputStyle
          }}
        />

        {/* Right side controls: Clear (X) + Dropdown Caret */}
        <div 
          style={{
            position: 'absolute',
            right: '8px',
            display: 'flex',
            alignItems: 'center',
            gap: '4px'
          }}
        >
          {clearable && (value || searchTerm) && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              title="Clear selection"
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: '2px',
                display: 'flex',
                alignItems: 'center',
                borderRadius: '50%',
                transition: 'color 0.15s ease'
              }}
              onMouseEnter={(e) => e.currentTarget.style.color = 'var(--status-danger-text, #F87171)'}
              onMouseLeave={(e) => e.currentTarget.style.color = 'var(--text-muted)'}
            >
              <X size={14} />
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              if (!disabled) {
                setIsOpen(prev => !prev);
                inputRef.current?.focus();
              }
            }}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '2px',
              display: 'flex',
              alignItems: 'center'
            }}
          >
            <ChevronDown 
              size={15} 
              style={{
                transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 0.15s ease'
              }} 
            />
          </button>
        </div>
      </div>

      {/* Floating Dropdown Menu */}
      {isOpen && !disabled && (
        <div
          ref={listRef}
          className="searchable-select-menu"
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            maxHeight: dropdownMaxHeight,
            overflowY: 'auto',
            backgroundColor: 'var(--bg-card-solid, #292F35)',
            border: '1px solid var(--border-strong, #56606A)',
            borderRadius: 'var(--radius-md, 8px)',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.5), 0 8px 10px -6px rgba(0, 0, 0, 0.4)',
            zIndex: 9999,
            padding: '4px 0'
          }}
        >
          {/* Header Status Bar */}
          <div
            style={{
              padding: '6px 12px',
              fontSize: '0.72rem',
              color: 'var(--text-muted)',
              borderBottom: '1px solid var(--border-color)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              backgroundColor: 'var(--bg-table-head, #22282E)'
            }}
          >
            <span>
              Showing {visibleOptions.length} of {filteredOptions.length} matching {filteredOptions.length === 1 ? 'record' : 'records'}
            </span>
            {filteredOptions.length > 100 && (
              <span style={{ color: 'var(--accent-text)', fontWeight: '600' }}>
                Type to narrow search
              </span>
            )}
          </div>

          {/* List of Options */}
          {visibleOptions.length > 0 ? (
            visibleOptions.map((opt, idx) => {
              const isSelected = selectedOption && (
                selectedOption.value === opt.value || selectedOption.label === opt.label
              );
              const isHighlighted = idx === highlightedIndex;

              return (
                <div
                  key={`${opt.value}-${idx}`}
                  onClick={() => handleSelect(opt)}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  style={{
                    padding: '8px 12px',
                    cursor: 'pointer',
                    backgroundColor: isHighlighted 
                      ? 'var(--bg-subtle-hover, rgba(245, 185, 92, 0.18))' 
                      : (isSelected ? 'var(--bg-subtle, rgba(229, 139, 42, 0.12))' : 'transparent'),
                    borderLeft: isSelected 
                      ? '3px solid var(--accent-primary, #E58B2A)' 
                      : (isHighlighted ? '3px solid var(--accent-secondary, #F5B95C)' : '3px solid transparent'),
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '8px',
                    transition: 'background-color 0.1s ease',
                    fontSize: '0.85rem'
                  }}
                >
                  {renderOption ? (
                    renderOption(opt, { isSelected, isHighlighted })
                  ) : (
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ 
                        fontWeight: isSelected ? '700' : '600', 
                        color: isSelected ? 'var(--accent-text, #F5B95C)' : 'var(--text-primary, #F2F2EF)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}>
                        {opt.label}
                      </div>

                      {/* Optional Sub-information (e.g. Code, GST, State) */}
                      {(opt.subLabel || opt.customerCode || opt.gstin || opt.state) && (
                        <div style={{ 
                          fontSize: '0.74rem', 
                          color: 'var(--text-muted)', 
                          marginTop: '2px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          flexWrap: 'wrap'
                        }}>
                          {opt.customerCode && (
                            <span style={{ 
                              fontFamily: 'monospace', 
                              color: 'var(--accent-text)', 
                              fontWeight: '700' 
                            }}>
                              {opt.customerCode}
                            </span>
                          )}
                          {opt.state && (
                            <span style={{ 
                              padding: '1px 5px', 
                              borderRadius: '3px', 
                              backgroundColor: 'var(--bg-input)', 
                              border: '1px solid var(--border-color)',
                              fontSize: '0.7rem' 
                            }}>
                              {opt.state}
                            </span>
                          )}
                          {opt.registrationType && (
                            <span style={{ 
                              color: opt.registrationType === 'Regular' ? 'var(--status-success-text)' : 'var(--text-muted)',
                              fontSize: '0.7rem' 
                            }}>
                              • {opt.registrationType}
                            </span>
                          )}
                          {(opt.gstin || opt.gstNumber) && (
                            <span style={{ fontFamily: 'monospace', fontSize: '0.7rem' }}>
                              GSTIN: {opt.gstin || opt.gstNumber}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {isSelected && (
                    <Check size={16} color="var(--accent-text, #F5B95C)" style={{ flexShrink: 0, marginTop: '2px' }} />
                  )}
                </div>
              );
            })
          ) : (
            <div
              style={{
                padding: '16px 12px',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '0.84rem'
              }}
            >
              <div>No matching records found for "{searchTerm}"</div>
              {allowCustom && (
                <button
                  type="button"
                  onClick={() => {
                    onChange && onChange(searchTerm, null);
                    setIsOpen(false);
                  }}
                  className="btn btn-secondary"
                  style={{
                    marginTop: '8px',
                    fontSize: '0.76rem',
                    padding: '4px 10px'
                  }}
                >
                  Use "{searchTerm}" as custom value
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default SearchableSelect;
