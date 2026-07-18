import React, { useState, useEffect, useRef } from 'react';
import { Search, X, ChevronDown, Check } from 'lucide-react';
import api from '../services/api';

export const SearchSelect = ({
  id,
  label,
  endpoint,
  searchParam = 'search',
  queryParams = {},
  value,
  onChange,
  placeholder = 'Type to search master...',
  getOptionLabel = (opt) => opt.name,
  getOptionSubtext = (opt) => opt.group_name || opt.gst_number || opt.hsn_code || '',
  getOptionValue = (opt) => opt.id,
  disabled = false,
  required = false,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [options, setOptions] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const wrapperRef = useRef(null);

  // Find currently selected option object if value is an ID or object
  const selectedOption =
    typeof value === 'object' && value !== null
      ? value
      : options.find((opt) => getOptionValue(opt) === value) || null;

  // Handle outside clicks to close dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch options from API when search term or dropdown open state changes
  useEffect(() => {
    let active = true;

    const fetchResults = async () => {
      setLoading(true);
      try {
        const params = {
          [searchParam]: searchTerm,
          limit: 50,
          ...queryParams,
        };
        const res = await api.get(endpoint, { params });
        if (active) {
          setOptions(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        console.error('SearchSelect fetch error:', err);
        if (active) setOptions([]);
      } finally {
        if (active) setLoading(false);
      }
    };

    // If dropdown is open OR we have a search term OR options are not loaded yet, fetch!
    if (isOpen || searchTerm || options.length === 0) {
      const timer = setTimeout(fetchResults, 150);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }
  }, [searchTerm, isOpen, endpoint, searchParam, JSON.stringify(queryParams)]);

  const handleSelect = (option) => {
    onChange(option);
    setSearchTerm('');
    setIsOpen(false);
    setFocusedIndex(-1);
  };

  const handleClear = (e) => {
    e.stopPropagation();
    onChange(null);
    setSearchTerm('');
  };

  const handleKeyDown = (e) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else {
        setFocusedIndex((prev) => (prev < options.length - 1 ? prev + 1 : prev));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (isOpen) {
        setFocusedIndex((prev) => (prev > 0 ? prev - 1 : 0));
      }
    } else if (e.key === 'Enter') {
      if (isOpen && focusedIndex >= 0 && options[focusedIndex]) {
        e.preventDefault();
        handleSelect(options[focusedIndex]);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div className="form-group search-select-container" ref={wrapperRef}>
      {label && (
        <label className="form-label" htmlFor={id}>
          {label} {required && <span style={{ color: 'var(--danger)' }}>*</span>}
        </label>
      )}

      <div className="search-select-input-wrapper">
        <Search className="search-icon" size={16} />
        
        <input
          id={id}
          type="text"
          className={`search-select-input ${selectedOption ? 'has-value' : ''}`}
          placeholder={selectedOption ? getOptionLabel(selectedOption) : placeholder}
          value={isOpen ? searchTerm : selectedOption ? getOptionLabel(selectedOption) : ''}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          autoComplete="off"
        />

        {selectedOption ? (
          <button
            type="button"
            className="clear-btn"
            onClick={handleClear}
            title="Clear selection"
            id={`${id}-clear`}
          >
            <X size={16} />
          </button>
        ) : (
          <ChevronDown className="search-icon" size={16} style={{ left: 'auto', right: '0.75rem' }} />
        )}
      </div>

      {isOpen && (
        <div className="search-select-dropdown" id={`${id}-dropdown`}>
          {loading ? (
            <div className="search-select-no-results">Loading master records...</div>
          ) : options.length === 0 ? (
            <div className="search-select-no-results">
              No matching records found. Create in Master first!
            </div>
          ) : (
            options.map((opt, index) => {
              const labelText = getOptionLabel(opt);
              const subtext = getOptionSubtext(opt);
              const isSelected = selectedOption && getOptionValue(selectedOption) === getOptionValue(opt);
              const isFocused = index === focusedIndex;

              return (
                <div
                  key={getOptionValue(opt)}
                  id={`${id}-option-${opt.id}`}
                  className={`search-select-option ${isFocused ? 'focused' : ''}`}
                  onClick={() => handleSelect(opt)}
                  onMouseEnter={() => setFocusedIndex(index)}
                >
                  <div>
                    <div style={{ fontWeight: 500 }}>{labelText}</div>
                    {subtext && <div className="option-subtext">{subtext}</div>}
                  </div>
                  {isSelected && <Check size={16} style={{ color: 'var(--accent-primary)' }} />}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
