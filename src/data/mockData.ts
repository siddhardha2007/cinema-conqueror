import { Movie, Theater, Seat } from '@/contexts/BookingContext';
import darkKnight from "@/assets/dark-knight.jpg";
import inception from "@/assets/inception.jpg";
import interstellar from "@/assets/interstellar.jpg";
import oppenheimer from "@/assets/oppenheimer.jpg";
import { BASE_PRICE, GRID, HALL_ROWS, classPrice } from './hallLayout';

export const movies: Movie[] = [
  {
    id: '1',
    title: "The Dark Knight",
    rating: 9.0,
    duration: "2h 32m",
    genre: "Action",
    language: "English",
    image: darkKnight,
    releaseDate: "Dec 15, 2024",
    description: "Batman faces his greatest challenge yet as the Joker wreaks havoc on Gotham City, testing the Dark Knight's resolve and moral code.",
    cast: ["Christian Bale", "Heath Ledger", "Aaron Eckhart", "Gary Oldman"],
    director: "Christopher Nolan",
    trailer: "https://example.com/trailer1"
  },
  {
    id: '2',
    title: "Inception",
    rating: 8.8,
    duration: "2h 28m",
    genre: "Sci-Fi",
    language: "English",
    image: inception,
    releaseDate: "Dec 22, 2024",
    description: "A skilled thief enters people's dreams to steal secrets, but must perform the seemingly impossible task of inception - planting an idea instead of stealing one.",
    cast: ["Leonardo DiCaprio", "Marion Cotillard", "Tom Hardy", "Ellen Page"],
    director: "Christopher Nolan",
    trailer: "https://example.com/trailer2"
  },
  {
    id: '3',
    title: "Interstellar",
    rating: 8.6,
    duration: "2h 49m",
    genre: "Sci-Fi",
    language: "English",
    image: interstellar,
    releaseDate: "Dec 18, 2024",
    description: "A team of explorers travel through a wormhole in space in an attempt to ensure humanity's survival as Earth faces environmental collapse.",
    cast: ["Matthew McConaughey", "Anne Hathaway", "Jessica Chastain", "Michael Caine"],
    director: "Christopher Nolan",
    trailer: "https://example.com/trailer3"
  },
  {
    id: '4',
    title: "Oppenheimer",
    rating: 8.4,
    duration: "3h 00m",
    genre: "Biography",
    language: "English",
    image: oppenheimer,
    releaseDate: "Dec 25, 2024",
    description: "The story of American scientist J. Robert Oppenheimer and his role in the development of the atomic bomb during World War II.",
    cast: ["Cillian Murphy", "Emily Blunt", "Matt Damon", "Robert Downey Jr."],
    director: "Christopher Nolan",
    trailer: "https://example.com/trailer4"
  }
];

export const theaters: Theater[] = [
  {
    id: '1',
    name: "Mohini Cinemas Dolby Atmos",
    location: "Gajuwaka, Vizag",
    distance: "2.1 km",
    amenities: ["Dolby Atmos", "Air Conditioning", "Online Booking", "Parking"],
    showtimes: [
      { id: '1', time: "06:20 PM", type: "2D", price: 150, availableSeats: 120 },
      { id: '2', time: "09:45 PM", type: "2D", price: 180, availableSeats: 95 },
      { id: '3', time: "10:30 AM", type: "2D", price: 120, availableSeats: 140 },
      { id: '4', time: "02:15 PM", type: "2D", price: 150, availableSeats: 85 }
    ]
  },
  {
    id: '2',
    name: "Sri Venkateswara Theatres Dolby 7.1 4K A/C",
    location: "Vizag",
    distance: "3.5 km",
    amenities: ["Dolby 7.1", "4K Projection", "Air Conditioning", "Digital Sound"],
    showtimes: [
      { id: '5', time: "06:30 PM", type: "2D", price: 160, availableSeats: 110 },
      { id: '6', time: "10:00 PM", type: "2D", price: 190, availableSeats: 75 },
      { id: '7', time: "11:00 AM", type: "2D", price: 130, availableSeats: 130 },
      { id: '8', time: "03:00 PM", type: "2D", price: 160, availableSeats: 90 }
    ]
  },
  {
    id: '3',
    name: "INOX Vizag Chitralaya Mall",
    location: "Chitralaya Mall, Vizag",
    distance: "4.2 km",
    amenities: ["Premium Seats", "Food Court", "Mall Shopping", "Valet Parking"],
    showtimes: [
      { id: '9', time: "10:40 PM", type: "2D", price: 250, availableSeats: 60 },
      { id: '10', time: "12:30 PM", type: "2D", price: 220, availableSeats: 80 },
      { id: '11', time: "04:15 PM", type: "Premium", price: 350, availableSeats: 45 },
      { id: '12', time: "07:45 PM", type: "Premium", price: 380, availableSeats: 30 }
    ]
  },
  {
    id: '4',
    name: "Urvasi Theater Dolby 2K A/C",
    location: "Vishakhapatnam",
    distance: "5.8 km",
    amenities: ["Dolby 2K", "Air Conditioning", "Digital Projection", "Comfortable Seating"],
    showtimes: [
      { id: '13', time: "06:00 PM", type: "2D", price: 140, availableSeats: 100 },
      { id: '14', time: "09:15 PM", type: "2D", price: 170, availableSeats: 85 },
      { id: '15', time: "01:00 PM", type: "2D", price: 140, availableSeats: 120 }
    ]
  },
  {
    id: '5',
    name: "Sangam Theatre 4K Dolby Atmos",
    location: "Vizag",
    distance: "3.9 km",
    amenities: ["4K Projection", "Dolby Atmos", "Recliner Seats", "Cafeteria"],
    showtimes: [
      { id: '16', time: "06:30 PM", type: "4K", price: 200, availableSeats: 70 },
      { id: '17', time: "10:00 PM", type: "4K", price: 230, availableSeats: 50 },
      { id: '18', time: "02:30 PM", type: "4K", price: 180, availableSeats: 90 }
    ]
  },
  {
    id: '6',
    name: "Natraj Theater",
    location: "MVP Colony, Vizag",
    distance: "2.8 km",
    amenities: ["Classic Cinema", "Air Conditioning", "Traditional Seating", "Snacks Counter"],
    showtimes: [
      { id: '19', time: "06:45 PM", type: "2D", price: 120, availableSeats: 150 },
      { id: '20', time: "09:30 PM", type: "2D", price: 140, availableSeats: 130 },
      { id: '21', time: "12:00 PM", type: "2D", price: 100, availableSeats: 180 },
      { id: '22', time: "03:15 PM", type: "2D", price: 120, availableSeats: 160 }
    ]
  },
  {
    id: '7',
    name: "STBL Cine World Madhurawada",
    location: "Madhurawada, Vizag",
    distance: "6.7 km",
    amenities: ["Digital Projection", "Surround Sound", "Online Booking", "Parking"],
    showtimes: [
      { id: '23', time: "09:15 PM", type: "2D", price: 160, availableSeats: 95 },
      { id: '24', time: "01:30 PM", type: "2D", price: 140, availableSeats: 110 },
      { id: '25', time: "05:45 PM", type: "2D", price: 160, availableSeats: 80 }
    ]
  },
  {
    id: '8',
    name: "Miraj Cinemas Bupathi Surya Central",
    location: "Dondaparthy, Vizag",
    distance: "8.1 km",
    amenities: ["Premium Experience", "Food Court", "Reserved Parking", "VIP Lounge"],
    showtimes: [
      { id: '26', time: "10:40 PM", type: "Premium", price: 280, availableSeats: 40 },
      { id: '27', time: "02:00 PM", type: "Premium", price: 250, availableSeats: 55 },
      { id: '28', time: "06:15 PM", type: "Premium", price: 280, availableSeats: 35 }
    ]
  }
];

/** Small seeded random generator, so a show always has the same sold seats. */
const seeded = (seed: string) => {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** The whole hall from `hallLayout`. `availableSeats` seats are free; the rest are sold, more often
 *  towards the back and the centre, as in a real house. The same `seed` (the show) gives the same hall. */
export const generateSeats = (availableSeats: number = 150, basePrice: number = BASE_PRICE, seed = 'demo'): Seat[] => {
  const random = seeded(seed);
  const seats = HALL_ROWS.flatMap(({ row, seatClass, from, to }) =>
    Array.from({ length: to - from + 1 }, (_, k): Seat => ({
      id: `${row}${k + 1}`,
      row,
      number: k + 1,
      column: from + k,
      type: seatClass,
      price: classPrice(seatClass, basePrice),
      isBooked: false,
      isSelected: false,
    })));

  const demand = seats.map((seat, index) => {
    const backness = 1 - HALL_ROWS.findIndex(h => h.row === seat.row) / (HALL_ROWS.length - 1);
    const centrality = 1 - Math.abs(seat.column! - (GRID.columns + 1) / 2) / (GRID.columns / 2);
    return { index, key: Math.pow(random(), 1 / ((0.25 + backness) * (0.35 + centrality))) };
  }).sort((a, b) => b.key - a.key);

  demand.slice(0, Math.max(0, seats.length - availableSeats))
    .forEach(({ index }) => { seats[index].isBooked = true; });
  return seats;
};
