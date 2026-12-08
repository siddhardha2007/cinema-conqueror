import { useNavigate, Navigate } from "react-router-dom";
import { useBooking } from "@/contexts/BookingContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, MapPin, Star, Clock, Car, Coffee, Volume2, Armchair, Loader2, Navigation, Phone, Globe, RefreshCw, Zap } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useState, useEffect } from "react";
import { theaterService, Theater } from "@/services/theaterService";
import { searchPlace } from "@/services/geocode";
import { Input } from "@/components/ui/input";
import { SCREEN_SIZES } from "@/data/screenSize";

const TheaterSelection = () => {
  const navigate = useNavigate();
  const { state, dispatch } = useBooking();
  const { toast } = useToast();
  const [location, setLocation] = useState<{lat: number, lng: number} | null>(null);
  const [nearbyTheaters, setNearbyTheaters] = useState<Theater[]>([]);
  const [loading, setLoading] = useState(false);
  const [locationError, setLocationError] = useState<string>("");
  const [query, setQuery] = useState("");
  const [placeLabel, setPlaceLabel] = useState("");

  const SAVED_KEY = "cc:lastLocation";
  const readSaved = (): { lat: number; lng: number; name?: string } | null => {
    try { return JSON.parse(localStorage.getItem(SAVED_KEY) || "null"); } catch { return null; }
  };
  const save = (p: { lat: number; lng: number; name?: string }) => {
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(p)); } catch { /* private mode: fine */ }
  };

  /** Real cinemas around a point (OpenStreetMap), with demo showtimes for the selected movie. */
  const loadTheaters = async (lat: number, lng: number, placeName?: string) => {
    setLocation({ lat, lng });
    setPlaceLabel(placeName ?? "");
    save({ lat, lng, name: placeName });
    setLoading(true);
    setLocationError("");
    try {
      const found = await theaterService.findNearbyTheaters(lat, lng, state.selectedMovie!.id);
      setNearbyTheaters(found);
      if (found.length === 0) setLocationError("No cinemas found near here. Try searching a bigger town nearby.");
    } catch (error) {
      console.error('Error finding theaters:', error);
      setNearbyTheaters([]);
      setLocationError("Could not load cinemas right now. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const getCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocationError("This browser cannot share your location. Search your area below instead.");
      return;
    }
    setLoading(true);
    setLocationError("");
    const ok = (position: GeolocationPosition) => loadTheaters(position.coords.latitude, position.coords.longitude, "your location");
    const fail = (error: GeolocationPositionError) => {
      // Denied or unavailable: use the last place we knew, otherwise ask for a place name.
      const saved = readSaved();
      if (saved) {
        loadTheaters(saved.lat, saved.lng, saved.name);
      } else {
        setLoading(false);
        setLocationError(error.code === error.PERMISSION_DENIED
          ? "Location is blocked. Allow it in the browser, or search your area below."
          : "Could not get your location. Search your area below.");
      }
    };
    // Precise first (GPS); if that is slow, a rough fix (wifi / mobile network) is good enough for cinemas.
    navigator.geolocation.getCurrentPosition(ok, (err) => {
      if (err.code === err.PERMISSION_DENIED) return fail(err);
      navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
    }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 300000 });
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setLoading(true);
    setLocationError("");
    try {
      const place = await searchPlace(query);
      if (!place) {
        setLoading(false);
        setLocationError(`Could not find "${query}". Try a city or area name.`);
        return;
      }
      await loadTheaters(place.lat, place.lng, place.name.split(",").slice(0, 2).join(","));
    } catch {
      setLoading(false);
      setLocationError("Place search is not available right now. Try again in a moment.");
    }
  };

  // Auto-fetch location on component mount
  useEffect(() => {
    if (state.selectedMovie) getCurrentLocation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!state.selectedMovie) return <Navigate to="/" replace />;

  const displayTheaters = nearbyTheaters;

  const handleShowtimeSelect = (theater: any, showtime: any) => {
    dispatch({ type: 'SELECT_THEATER', payload: theater });
    dispatch({ type: 'SELECT_SHOWTIME', payload: showtime });
    navigate('/seats');
  };

  const getAmenityIcon = (amenity: string) => {
    switch (amenity.toLowerCase()) {
      case 'parking': return <Car className="h-4 w-4" />;
      case 'food court':
      case 'café':
      case 'gourmet food': return <Coffee className="h-4 w-4" />;
      case 'dolby atmos': return <Volume2 className="h-4 w-4" />;
      case 'recliner seats':
      case 'premium seats': return <Armchair className="h-4 w-4" />;
      default: return <Star className="h-4 w-4" />;
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
          <div className="text-center">
            <h1 className="font-semibold">{state.selectedMovie.title}</h1>
            <p className="text-sm text-muted-foreground">{state.selectedMovie.duration} • {state.selectedMovie.language}</p>
          </div>
          <div></div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <div className="mb-8">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h1 className="text-3xl font-bold mb-2">Select Cinema</h1>
              <p className="text-muted-foreground">
                {location ? `Theaters near your location` : "Choose your preferred theater and showtime"}
              </p>
            </div>
            <Button 
              onClick={getCurrentLocation} 
              disabled={loading}
              variant="outline"
              className="flex items-center gap-2"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Navigation className="h-4 w-4" />
              )}
              {loading ? "Finding..." : "Find Nearby"}
            </Button>
          </div>
          
          {locationError && (
            <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 mb-4">
              <p className="text-destructive text-sm">{locationError}</p>
            </div>
          )}
          
          <form onSubmit={handleSearch} className="flex gap-2 mb-4">
            <Input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search a city or area, e.g. MVP Colony, Visakhapatnam"
              aria-label="Search a city or area"
            />
            <Button type="submit" variant="secondary" disabled={loading || query.trim().length < 2}>Search</Button>
          </form>

          {location && !loading && nearbyTheaters.length > 0 && (
            <div className="bg-primary/10 border border-primary/20 rounded-lg p-4 mb-4">
              <p className="text-primary text-sm flex items-center gap-2">
                <MapPin className="h-4 w-4" />
                {nearbyTheaters.length} cinemas near {placeLabel || "this place"} (from OpenStreetMap). Showtimes and prices are demo values; screen sizes are estimates.
              </p>
            </div>
          )}
        </div>

        <div className="space-y-6">
          {loading && (
            <div className="text-center py-12">
              <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
              <p className="text-muted-foreground">Finding theaters near you...</p>
            </div>
          )}
          
          {!loading && displayTheaters.length === 0 && (
            <div className="text-center py-12 text-muted-foreground">
              <MapPin className="h-8 w-8 mx-auto mb-3" />
              <p>Allow location access or search your area above to see real cinemas near you.</p>
            </div>
          )}

          {!loading && displayTheaters.map((theater) => (
            <div key={theater.id} className="cinema-card p-6 animate-fade-in">
              {/* Theater Info */}
              <div className="mb-6">
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="text-xl font-bold mb-1">{theater.name}</h3>
                    <div className="flex items-center text-muted-foreground">
                      <MapPin className="h-4 w-4 mr-1" />
                      {theater.location} • {theater.distance}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                  {theater.rating > 0 && (
                    <Badge variant="outline" className="text-cinema-gold border-cinema-gold">
                      <Star className="h-3 w-3 mr-1 fill-current" />
                      {theater.rating.toFixed(1)}
                    </Badge>
                  )}
                  {theater.coordinates && (
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${theater.coordinates.lat},${theater.coordinates.lng}`}
                      target="_blank" rel="noopener noreferrer"
                      className="text-xs text-primary underline underline-offset-2"
                    >
                      Directions
                    </a>
                  )}
                  </div>
                </div>

                {/* Amenities */}
                <div className="flex flex-wrap gap-2">
                  {theater.screenSize && (
                    <Badge variant="outline" title="Estimated from the cinema's name and listing">
                      {SCREEN_SIZES[theater.screenSize].label} (est.)
                    </Badge>
                  )}
                  {theater.amenities.map((amenity, index) => (
                    <Badge key={index} variant="secondary" className="flex items-center gap-1">
                      {getAmenityIcon(amenity)}
                      {amenity}
                    </Badge>
                  ))}
                </div>
              </div>

              {/* Showtimes */}
              <div>
                <h4 className="font-semibold mb-3 flex items-center">
                  <Clock className="h-4 w-4 mr-2" />
                  Show Times
                </h4>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                  {theater.showtimes.map((showtime) => (
                    <Button
                      key={showtime.id}
                      variant="outline"
                      className="flex flex-col h-auto p-3 hover:border-primary hover:bg-primary/5"
                      onClick={() => handleShowtimeSelect(theater, showtime)}
                    >
                      <span className="font-semibold text-lg">{showtime.time}</span>
                      <span className="text-xs text-muted-foreground">{showtime.type}</span>
                      <span className="text-sm font-medium text-cinema-red">₹{showtime.price}</span>
                      <span className="text-xs text-muted-foreground">
                        {showtime.availableSeats} seats available
                      </span>
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default TheaterSelection;