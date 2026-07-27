import React, { useState, useEffect, useRef } from 'react';
import { Search, X, ChevronDown, Check, Plus, Loader2 } from 'lucide-react';
import api from '../services/api';

export const SearchSelect = ({
  id,
  label,
  endpoint,
  searchParam = 'search',
  queryParams = {},
  value,
  onChange,
  onAfterSelect,
  placeholder = 'Type to search master...',
  getOptionLabel = (opt) => opt.name,
  getOptionSubtext = (opt) => opt.group_name || opt.gst_number || opt.hsn_code || '',
  getOptionValue = (opt) => opt.id,
  disabled = false,
  required = false,
  // ── Inline Creation Props ──
  allowCreate = false,
  createEndpoint,
  createEntityName,
  onCreateNew,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [options, setOptions] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const wrapperRef = useRef(null);
  const listRef = useRef(null);

  // Find currently selected option object if value is an ID or object
  const selectedOption =
    typeof value === 'object' && value !== null
      ? value
      : options.find((opt) => String(getOptionValue(opt)) === String(value)) || null;

  // Compute if inline creation option should be displayed
  const trimmedSearch = searchTerm.trim();
  const hasExactMatch = options.some(
    (opt) => getOptionLabel(opt).toLowerCase() === trimmedSearch.toLowerCase()
  );
  const showCreateOption = allowCreate && trimmedSearch.length > 0 && !hasExactMatch;
  const totalNavigable = options.length + (showCreateOption ? 1 : 0);
  const createIndex = options.length;

  // Handle outside clicks to close dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
        setFocusedIndex(-1);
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
          const data = Array.isArray(res.data) ? res.data : [];
          setOptions(data);
          setFocusedIndex(data.length > 0 ? 0 : showCreateOption ? 0 : -1);
        }
      } catch (err) {
        console.error('SearchSelect fetch error:', err);
        if (active) setOptions([]);
      } finally {
        if (active) setLoading(false);
      }
    };

    if (isOpen || searchTerm || options.length === 0) {
      const timer = setTimeout(fetchResults, 150);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }
  }, [searchTerm, isOpen, endpoint, searchParam, JSON.stringify(queryParams)]);

  // Scroll focused option into view
  useEffect(() => {
    if (focusedIndex >= 0 && listRef.current) {
      const item = listRef.current.children[focusedIndex];
      if (item) item.scrollIntoView({ block: 'nearest' });
    }
  }, [focusedIndex]);

  const handleSelect = (option) => {
    onChange(option);
    setSearchTerm('');
    setIsOpen(false);
    setFocusedIndex(-1);
    if (onAfterSelect) {
      setTimeout(() => onAfterSelect(option), 0);
    }
  };

  const handleCreate = async (nameToCreate) => {
    if (!nameToCreate || isCreating) return;
    setIsCreating(true);
    try {
      let newRecord;
      if (onCreateNew) {
        newRecord = await onCreateNew(nameToCreate);
      } else {
        const postUrl = createEndpoint || endpoint;
        const res = await api.post(postUrl, { name: nameToCreate });
        newRecord = res.data;
      }

      if (newRecord) {
        setOptions((prev) => [...prev, newRecord]);
        handleSelect(newRecord);
      }
    } catch (err) {
      console.error(`Failed to create ${createEntityName || 'record'}:`, err);
    } finally {
      setIsCreating(false);
    }
  };

  const handleClear = (e) => {
    e.stopPropagation();
    onChange(null);
    setSearchTerm('');
    setFocusedIndex(-1);
  };

  const handleKeyDown = (e) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
      } else {
        setFocusedIndex((prev) => (prev < totalNavigable - 1 ? prev + 1 : prev));
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (isOpen) {
        setFocusedIndex((prev) => (prev > 0 ? prev - 1 : 0));
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (isOpen) {
        if (focusedIndex >= 0 && focusedIndex < options.length) {
          handleSelect(options[focusedIndex]);
        } else if (focusedIndex === createIndex && showCreateOption) {
          handleCreate(trimmedSearch);
        } else if (options.length > 0) {
          handleSelect(options[0]);
        } else if (showCreateOption) {
          handleCreate(trimmedSearch);
        } else if (selectedOption) {
          setIsOpen(false);
          setFocusedIndex(-1);
          if (onAfterSelect) setTimeout(() => onAfterSelect(selectedOption), 0);
        }
      } else if (selectedOption) {
        if (onAfterSelect) setTimeout(() => onAfterSelect(selectedOption), 0);
      } else {
        setIsOpen(true);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setFocusedIndex(-1);
      setSearchTerm('');
    }
  };

  const entityTitle = createEntityName || 'record';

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
          disabled={disabled || isCreating}
          autoComplete="off"
        />

        {isCreating ? (
          <Loader2 className="search-icon spin" size={16} style={{ left: 'auto', right: '0.75rem', color: 'var(--accent-primary)' }} />
        ) : selectedOption ? (
          <button
            type="button"
            className="clear-btn"
            onClick={handleClear}
            title="Clear selection"
            id={`${id}-clear`}
            tabIndex={-1}
          >
            <X size={16} />
          </button>
        ) : (
          <ChevronDown className="search-icon" size={16} style={{ left: 'auto', right: '0.75rem' }} />
        )}
      </div>

      {isOpen && (
        <div className="search-select-dropdown" id={`${id}-dropdown`} ref={listRef}>
          {loading ? (
            <div className="search-select-no-results">Loading master records...</div>
          ) : options.length === 0 && !showCreateOption ? (
            <div className="search-select-no-results">
              No matching records found.
            </div>
          ) : (
            <>
              {options.map((opt, index) => {
                const labelText = getOptionLabel(opt);
                const subtext = getOptionSubtext(opt);
                const isSelected = selectedOption && String(getOptionValue(selectedOption)) === String(getOptionValue(opt));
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
              })}

              {/* ── Inline Create Option ── */}
              {showCreateOption && (
                <div
                  id={`${id}-option-create`}
                  className={`search-select-option ${focusedIndex === createIndex ? 'focused' : ''}`}
                  onClick={() => handleCreate(trimmedSearch)}
                  onMouseEnter={() => setFocusedIndex(createIndex)}
                  style={{
                    borderTop: options.length > 0 ? '1px solid rgba(255,255,255,0.1)' : 'none',
                    color: 'var(--accent-primary)',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.75rem',
                    background: focusedIndex === createIndex ? 'rgba(99,102,241,0.18)' : 'transparent',
                  }}
                >
                  <Plus size={16} />
                  <span>
                    {isCreating
                      ? `Creating "${trimmedSearch}"...`
                      : `+ Create "${trimmedSearch}" as new ${entityTitle}`}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
